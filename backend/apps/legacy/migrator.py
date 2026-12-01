"""Copies the production database (API v0.0.28) into this schema.

The legacy database is only read. Ids are kept (21-character nanoids,
UUIDs, and integer ids written as strings), so links, emails and bookmarks
keep pointing at the same things. The run is idempotent: a row whose id is
already here is skipped, so a delta run just before cutover only adds what
changed since the first run.

Each step counts what it copied, skipped and could not map, and the report
lists every row that needs a person's attention (for example two accounts
whose emails differ only in case).

What is deliberately not copied: sign-in sessions (everyone signs in again;
passwords keep working), the email queue, logs, AI chats and auto-answer
jobs, alerts, and per-document OCR state."""

import datetime
import decimal
import json
import logging
from collections import Counter, defaultdict
from dataclasses import dataclass, field

import psycopg
from psycopg.rows import dict_row
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from apps.accounts.models import NotificationSettings, User
from apps.dataroom.models import Activity, Assignment, DocumentType, Item, ItemAccess
from apps.knowledge.models import DocumentSet, DocumentSetFile, DocumentSetLink, QuestionnaireSet, QuestionnaireSetLink
from apps.orgs.models import Membership, Organization, Plan, Role
from apps.projects.models import ALL_FLAGS, Flag, Project, ProjectKind, Side, Team, TeamMember, TransactionType
from apps.reports.models import ReportComment
from apps.review.models import (
    Choice, CollectionItem, FormValue, KeyIssue, ProjectTemplate, Question, ReportChapter, Risk, RiskCategory,
    RiskComment, RiskCounter, RiskRating, RiskStatus, Template,
)
from apps.review.library import template_kind
from apps.rfi.models import Category, Certificate, Counter as RfiCounter, Response, Rfi, Supplier, Vendor
from apps.tasks.models import Task, TaskComment, TaskCounter, TaskEvent

log = logging.getLogger(__name__)
TRIAL = datetime.timedelta(days=30)


@dataclass
class Report:
    counts: dict = field(default_factory=lambda: defaultdict(Counter))
    attention: list = field(default_factory=list)
    compared: list = field(default_factory=list)  # (what, legacy count, count here)

    def add(self, step, what, n=1):
        self.counts[step][what] += n

    def flag(self, step, message):
        self.attention.append(f"{step}: {message}")

    def as_text(self) -> str:
        lines = ["Legacy migration report", ""]
        for step, c in self.counts.items():
            parts = ", ".join(f"{k} {v}" for k, v in sorted(c.items()))
            lines.append(f"{step:<22} {parts}")
        if self.compared:
            lines += ["", f"{'Compared':<22} {'legacy':>8} {'here':>8}"]
            lines += [f"{w:<22} {a:>8} {b:>8}" + ("   ← fewer" if b < a else "") for w, a, b in self.compared]
        if self.attention:
            lines += ["", f"Needs attention ({len(self.attention)}):"] + [f"  - {a}" for a in self.attention[:500]]
            if len(self.attention) > 500:
                lines.append(f"  … and {len(self.attention) - 500} more")
        return "\n".join(lines)


def _aware(v):
    if v is None:
        return None
    if isinstance(v, datetime.datetime) and timezone.is_naive(v):
        return timezone.make_aware(v, datetime.UTC)
    return v


def _date(v):
    if v is None:
        return None
    return v.date() if isinstance(v, datetime.datetime) else v


def _dec(v):
    if v in (None, ""):
        return None
    try:
        return decimal.Decimal(str(v).replace(",", ""))
    except decimal.InvalidOperation:
        return None


def _jsonlist(v):
    if v is None:
        return []
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            return []
    return [x for x in v if isinstance(x, str)] if isinstance(v, list) else []


class Migrator:
    def __init__(self, source_dsn: str, report: Report | None = None, only_org: str | None = None):
        self.dsn = source_dsn
        self.r = report or Report()
        self.only_org = only_org
        self.users: dict[str, User] = {}
        self.projects: dict[str, Project] = {}
        self.items: set[str] = set()

    # -- source -------------------------------------------------------------------------

    def __enter__(self):
        self.src = psycopg.connect(self.dsn, row_factory=dict_row, autocommit=False)
        self.src.execute("SET TRANSACTION READ ONLY")
        return self

    def __exit__(self, *exc):
        self.src.rollback()
        self.src.close()

    def rows(self, sql, params=None):
        with self.src.cursor() as cur:
            cur.execute(sql, params or {})
            return cur.fetchall()

    def stream(self, sql, params=None, size=2000):
        """Read a large table in batches through a server-side cursor, so memory stays flat
        however many rows the source holds."""
        self._cursors = getattr(self, "_cursors", 0) + 1
        with self.src.cursor(name=f"legacy_{self._cursors}") as cur:
            cur.itersize = size
            cur.execute(sql, params or {})
            yield from cur

    def org_filter(self, column="organization_id"):
        return f" AND {column} = %(org)s" if self.only_org else ""

    @property
    def p(self):
        return {"org": self.only_org}

    # -- run ------------------------------------------------------------------------------

    STEPS = ("users", "organizations", "memberships", "library", "projects", "teams", "dataroom", "assignments",
             "activity", "permissions", "project_templates", "entities", "form_values", "risks", "vendors", "suppliers", "rfis", "tasks",
             "report_comments", "knowledge", "submissions", "counters", "verify")

    def run(self, steps=None):
        for step in steps or self.STEPS:
            with transaction.atomic():
                getattr(self, f"step_{step}")()
            log.info("legacy step done", extra={"step": step})
        return self.r

    def _load_users(self):
        if not self.users:
            self.users = {u.id: u for u in User.objects.all()}

    def _load_projects(self):
        if not self.projects:
            self.projects = {p.id: p for p in Project.all_objects.select_related("organization", "creator")}

    def _template_ids(self):
        if not hasattr(self, "_tids"):
            from apps.review.models import Template

            self._tids = set(Template.objects.values_list("id", flat=True))
        return self._tids

    def _user(self, uid, fallback=None):
        self._load_users()
        return self.users.get(uid) or fallback

    # -- people and organizations ----------------------------------------------------------

    def step_users(self):
        step = "users"
        taken = {e.lower(): uid for uid, e in User.objects.values_list("id", "email")}
        new, existing = [], set(User.objects.values_list("id", flat=True))
        for u in self.rows("SELECT * FROM users ORDER BY created_at"):
            if u["id"] in existing:
                self.r.add(step, "already here")
                continue
            email = (u["email"] or "").strip().lower()
            if not email:
                self.r.flag(step, f"user {u['id']} has no email; skipped")
                self.r.add(step, "skipped")
                continue
            if email in taken:
                self.r.flag(step, f"user {u['id']} shares the email of user {taken[email]} (case differs); skipped, merge by hand")
                self.r.add(step, "skipped")
                continue
            ph = u["password_hash"] or ""
            password = f"bcrypt_legacy${ph}" if ph.startswith("$2") and u["active_status"] != "INVITED" else "!" + "legacy-unusable"
            new.append(User(
                id=u["id"], email=email, name=(u["name"] or email.split("@")[0])[:255], password=password,
                google_id=u.get("google_id") or "",
                email_verified_at=_aware(u["created_at"]) if u["email_confirmed"] else None,
                is_active=u["deleted_at"] is None and u["active_status"] != "INACTIVE",
                is_staff=u.get("role") == "ADMIN", created_at=_aware(u["created_at"]),
            ))
            taken[email] = u["id"]
            existing.add(u["id"])
        User.objects.bulk_create(new, batch_size=500)
        self.r.add(step, "copied", len(new))
        self.users = {}
        levels = {"everything": "everything", "mentions": "mentions", "none": "none"}
        have = set(NotificationSettings.objects.values_list("user_id", flat=True))
        ns = []
        for s in self.rows("SELECT * FROM user_notification_settings"):
            if s["user_id"] in have or not self._user(s["user_id"]):
                continue
            methods = [m.lower() for m in (s["alert_methods"] or [])]
            ns.append(NotificationSettings(user_id=s["user_id"], level=levels.get((s["alert_level"] or "").lower(), "everything"),
                                           email="email" in methods or not methods, own_activity=bool(s["own_activity_alerts"])))
            have.add(s["user_id"])
        for uid in set(self._user_ids()) - have:
            ns.append(NotificationSettings(user_id=uid))
        NotificationSettings.objects.bulk_create(ns, ignore_conflicts=True)
        self.r.add("notification settings", "copied", len(ns))

    def _user_ids(self):
        self._load_users()
        return list(self.users)

    def step_organizations(self):
        step = "organizations"
        have = set(Organization.all_objects.values_list("id", flat=True))
        slugs = set(Organization.all_objects.values_list("slug", flat=True))
        new = []
        for o in self.rows("SELECT * FROM organizations WHERE true" + (" AND id = %(org)s" if self.only_org else "") + " ORDER BY created_at", self.p):
            if o["id"] in have:
                self.r.add(step, "already here")
                continue
            owner = self._user(o["owner_id"])
            if not owner:
                self.r.flag(step, f"organization {o['id']} names a missing owner; skipped")
                self.r.add(step, "skipped")
                continue
            slug = o["slug"] or slugify(o["name"])[:60] or o["id"]
            if slug in slugs:
                slug = f"{slug}-{o['id'][:5]}"
            slugs.add(slug)
            plan = {"TRIAL": Plan.TRIAL, "ENTERPRISE": Plan.ENTERPRISE}.get((o["pricing_plan"] or "").upper(), Plan.TEAMS if o["subscription_id"] else Plan.TRIAL)
            created = _aware(o["created_at"])
            org = Organization(
                id=o["id"], name=o["name"], slug=slug, owner=owner, created_by=owner, plan=plan,
                max_seats=o["max_num_seats"] or o["num_seats"] or 10, stripe_customer_id=o["stripe_customer_id"] or "",
                logo_key=o.get("logo") or "", created_at=created, deleted_at=_aware(o["deleted_at"]),
                trial_ends_at=created + TRIAL if plan == Plan.TRIAL else None,
            )
            new.append(org)
            if o["subscription_id"]:
                self.r.flag(step, f"organization {o['id']} has Stripe subscription {o['subscription_id']}; run `migrate_legacy --stripe-sync` with STRIPE_SECRET_KEY set")
        Organization.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))

    def step_memberships(self):
        step = "memberships"
        orgs = set(Organization.all_objects.values_list("id", flat=True))
        have = set(Membership.objects.values_list("organization_id", "user_id"))
        new = []
        for m in self.rows("SELECT * FROM user_organization_roles WHERE deleted_at IS NULL" + self.org_filter(), self.p):
            key = (m["organization_id"], m["user_id"])
            if key in have:
                self.r.add(step, "already here")
                continue
            if m["organization_id"] not in orgs or not self._user(m["user_id"]):
                self.r.add(step, "skipped (missing user or organization)")
                continue
            new.append(Membership(organization_id=key[0], user_id=key[1], role=m["role"], created_at=_aware(m["created_at"])))
            have.add(key)
        Membership.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))
        # Owners named on an organization keep their seat even if their role row is gone.
        for org in Organization.all_objects.filter(id__in=orgs):
            if (org.id, org.owner_id) not in have:
                Membership.objects.create(organization=org, user_id=org.owner_id, role=Role.OWNER)
                self.r.add(step, "owner added")

    # -- library ----------------------------------------------------------------------------

    def step_library(self):
        """Organizations' own questions, templates and key issues. System rows
        are already loaded from the library export with the same ids."""
        step = "library"
        orgs = set(Organization.all_objects.values_list("id", flat=True))
        qs_have = set(Question.objects.values_list("id", flat=True))
        new_q = []
        for q in self.rows("SELECT * FROM questions WHERE NOT system_question" + self.org_filter(), self.p):
            if q["id"] in qs_have:
                continue
            if q["organization_id"] not in orgs:
                self.r.add(step, "question skipped (organization)")
                continue
            new_q.append(Question(id=q["id"], type=q["type"], scope=q["scope"] or "DOCUMENT_REVIEW", text=q["question"] or "",
                                  description=q["description"] or "", organization_id=q["organization_id"],
                                  creator=self._user(q["creator_id"]), created_at=_aware(q["created_at"]), deleted_at=_aware(q["deleted_at"])))
            qs_have.add(q["id"])
        Question.objects.bulk_create(new_q, batch_size=500)
        self.r.add(step, "questions", len(new_q))
        mine = {q.id for q in new_q}
        if mine:
            ch = [Choice(id=c["id"], question_id=c["question_id"], name=c["name"] or "", description=c["description"] or "", order=c["order"] or 0, other=bool(c["other"]))
                  for c in self.rows("SELECT * FROM question_choices WHERE deleted_at IS NULL AND question_id = ANY(%(ids)s)", {"ids": list(mine)})]
            Choice.objects.bulk_create(ch, ignore_conflicts=True)
            ci = [CollectionItem(collection_id=c["collection_id"], question_id=c["question_id"], order=i)
                  for i, c in enumerate(self.rows("SELECT * FROM collection_items WHERE deleted_at IS NULL AND collection_id = ANY(%(ids)s) ORDER BY created_at", {"ids": list(mine)}))
                  if c["question_id"] in qs_have]
            CollectionItem.objects.bulk_create(ci, ignore_conflicts=True)
            self.r.add(step, "choices", len(ch))

        t_have = set(Template.objects.values_list("id", flat=True))
        new_t = []
        for t in self.rows("SELECT * FROM templates WHERE NOT system_template" + self.org_filter(), self.p):
            if t["id"] in t_have or t["organization_id"] not in orgs:
                continue
            new_t.append(Template(id=t["id"], name=t["name"], slug=t["slug"] or slugify(t["name"])[:200] or t["id"], kind=template_kind(t["name"]),
                                  pages=t["pages"] or [], theme=t["theme"], version=t["version"] or 2, priority=t["priority"] or 0,
                                  clone_source=t["clone_source"] or "", organization_id=t["organization_id"], creator=self._user(t["creator_id"]),
                                  created_at=_aware(t["created_at"]), deleted_at=_aware(t["deleted_at"])))
            if not t["pages"] and t["content"]:
                self.r.flag(step, f"template {t['id']} only has v1 content; open it in the builder to rebuild its pages")
        Template.objects.bulk_create(new_t)
        self.r.add(step, "templates", len(new_t))
        tids = [t.id for t in new_t]
        if tids:
            types = self._doc_types()
            through = Template.document_types.through
            through.objects.bulk_create([through(template_id=r["template_id"], documenttype_id=types[r["document_type_id"]])
                                         for r in self.rows("SELECT * FROM template_document_types WHERE deleted_at IS NULL AND template_id = ANY(%(ids)s)", {"ids": tids})
                                         if r["document_type_id"] in types], ignore_conflicts=True)
            chapters = set(ReportChapter.objects.values_list("id", flat=True))
            ct = Template.chapters.through
            ct.objects.bulk_create([ct(template_id=r["template_id"], reportchapter_id=r["report_chapter_id"])
                                    for r in self.rows("SELECT * FROM template_report_chapters WHERE template_id = ANY(%(ids)s)", {"ids": tids})
                                    if r["report_chapter_id"] in chapters], ignore_conflicts=True)

        k_have = set(KeyIssue.objects.values_list("id", flat=True))
        new_k = []
        for k in self.rows("SELECT * FROM key_issues WHERE NOT system_key_issue" + self.org_filter(), self.p):
            if k["id"] in k_have or k["organization_id"] not in orgs:
                continue
            conds = []
            for c in k["suggestion_conditions"] or []:
                ans = c.get("answer")
                conds.append({"question_id": c.get("formValueRef"), "answer": ans, "answer_is_ref": c.get("isCustomValueAnswer") is False and ans in qs_have})
            new_k.append(KeyIssue(id=k["id"], title=k["title"] or "", content=k["content"] or "", recommendation_title=k["recommendation_title"] or "",
                                  recommendation=k["recommendation"] or "", risk_rating=k["risk_rating"] or RiskRating.LOW, conditions=conds,
                                  organization_id=k["organization_id"], creator=self._user(k["owner_id"]), created_at=_aware(k["created_at"]),
                                  deleted_at=_aware(k["deleted_at"])))
        KeyIssue.objects.bulk_create(new_k)
        self.r.add(step, "key issues", len(new_k))
        if new_k:
            types = self._doc_types()
            kt = KeyIssue.document_types.through
            kt.objects.bulk_create([kt(keyissue_id=r["key_issue_id"], documenttype_id=types[r["document_type_id"]])
                                    for r in self.rows("SELECT * FROM key_issue_document_types WHERE deleted_at IS NULL AND key_issue_id = ANY(%(ids)s)", {"ids": [k.id for k in new_k]})
                                    if r["document_type_id"] in types], ignore_conflicts=True)

    def _doc_types(self) -> dict:
        """Legacy document type id or name -> this platform's id."""
        if not hasattr(self, "_types"):
            self._types = {}
            for t in DocumentType.objects.all():
                self._types[t.id] = t.id
                self._types[t.name] = t.id
                self._types[t.id.lower()] = t.id
        return self._types

    # -- projects and teams -------------------------------------------------------------------

    def step_projects(self):
        step = "projects"
        orgs = {o.id: o for o in Organization.all_objects.all()}
        have = set(Project.all_objects.values_list("id", flat=True))
        slugs = set(Project.all_objects.values_list("slug", flat=True))
        txn = {t.lower(): t for t in TransactionType.values}
        laws = defaultdict(list)
        for law in self.rows("SELECT project_id, name, display_name FROM project_applicable_laws WHERE deleted_at IS NULL ORDER BY id"):
            laws[law["project_id"]].append({"name": law["name"], "display_name": law["display_name"]})
        new = []
        for p in self.rows("SELECT * FROM projects WHERE true" + self.org_filter(), self.p):
            if p["id"] in have:
                self.r.add(step, "already here")
                continue
            org = orgs.get(p["organization_id"])
            if not org:
                self.r.add(step, "skipped (organization)")
                continue
            creator = self._user(p["creator_id"]) or org.owner
            slug = p["slug"] or slugify(p["name"])[:60] or p["id"]
            if slug in slugs:
                slug = f"{slug}-{p['id'][:5]}"
            slugs.add(slug)
            raw = (p["transaction_type"] or "").upper()
            # Legacy MDS is what this platform calls supply chain due diligence.
            t = TransactionType.SUPPLY_CHAIN if raw == "MDS" else txn.get(raw.lower(), TransactionType.OTHER if raw else None)
            kind = {
                TransactionType.ASSET_SALE: ProjectKind.MERGERS_ACQUISITIONS, TransactionType.SHARE_SALE: ProjectKind.MERGERS_ACQUISITIONS,
                TransactionType.IPO: ProjectKind.MERGERS_ACQUISITIONS, TransactionType.SUPPLY_CHAIN: ProjectKind.DOCUMENT_SHARING,  # legacy "Document sharing" created MDS
                TransactionType.TENDER: ProjectKind.SEND_QUESTIONNAIRE, TransactionType.QUESTIONNAIRE: ProjectKind.ANSWER_QUESTIONS,
                TransactionType.SELF_ASSESSMENT: ProjectKind.SELF_ASSESSMENT,
            }.get(t, ProjectKind.BLANK)
            new.append(Project(id=p["id"], organization=org, name=p["name"], slug=slug, kind=kind, transaction_type=t or "",
                               industry=p["industry_sector"] or "", client_role=p["client_role"] or "", description=p["description"] or p.get("onboarding_description") or "",
                               assessment_type=(p.get("assessment_type") or "").upper()[:40], applicable_laws=laws.get(p["id"], []),
                               cover_image_key=p["cover_image_key"] or "", target_date=_date(p["due_date"]), review_date=_date(p.get("review_date")), creator=creator,
                               created_at=_aware(p["created_at"]), deleted_at=_aware(p["deleted_at"])))
        Project.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))
        self.projects = {}

    def step_teams(self):
        """Legacy project roles become teams. Full access gives every switch,
        edit lets people raise requests, view only shows what's shared."""
        step = "teams"
        self._load_projects()
        roles = defaultdict(dict)  # project -> role name -> row
        for r in self.rows("SELECT * FROM project_roles WHERE deleted_at IS NULL"):
            roles[r["project_id"]][r["name"]] = r
        # Only people who still belong to the project's organization join its teams. Legacy kept
        # project roles after someone left the organization; carrying those over would hand the
        # access back the moment that person was invited again.
        live = set(Membership.objects.values_list("organization_id", "user_id"))
        members = defaultdict(list)
        for m in self.rows("SELECT * FROM user_project_roles WHERE deleted_at IS NULL"):
            project = self.projects.get(m["project_id"])
            if project and (project.organization_id, m["user_id"]) not in live:
                self.r.add(step, "skipped (no longer in the organization)")
                continue
            members[m["project_id"]].append(m)
        existing = set(Team.objects.values_list("project_id", "name"))
        made = 0
        for pid, project in self.projects.items():
            if not roles[pid] and not members[pid]:
                continue
            names = set(roles[pid]) | {m["role"] for m in members[pid]}
            teams = {}
            for name in sorted(names):
                r = roles[pid].get(name, {"display_name": None, "access_level": "full_access" if name == "MANAGER" else "view_only"})
                display = r["display_name"] or name.replace("_", " ").title()
                managers = name == "MANAGER"
                if managers:
                    display = Team.MANAGERS_NAME
                if (pid, display) in existing:
                    teams[name] = Team.objects.get(project_id=pid, name=display)
                    continue
                side = Side.SELL if "SELL" in name else Side.BUY if "BUY" in name else Side.NEUTRAL
                level = r["access_level"]
                flags = list(ALL_FLAGS) if level == "full_access" else [Flag.CREATE_RFIS.value] if level == "edit" else []
                teams[name] = Team.objects.create(project=project, name=display[:255], side=side, is_managers=managers, flags=flags)
                existing.add((pid, display))
                made += 1
            tm = [TeamMember(team=teams[m["role"]], user_id=m["user_id"]) for m in members[pid] if self._user(m["user_id"]) and m["role"] in teams]
            have = set(TeamMember.objects.filter(team__project_id=pid).values_list("team_id", "user_id"))
            TeamMember.objects.bulk_create([t for t in tm if (t.team_id, t.user_id) not in have])
            self.r.add(step, "members", len(tm))
        self.r.add(step, "teams", made)

    # -- data room ------------------------------------------------------------------------------

    def step_dataroom(self):
        step = "dataroom"
        self._load_projects()
        self.items = set(Item.objects.values_list("id", flat=True))
        dirs = self.rows("SELECT * FROM data_room_directories WHERE true" + self.org_filter(), self.p)
        by_id = {d["id"]: d for d in dirs if d["project_id"] in self.projects}
        # Parents first, so every folder's parent exists when it's written.
        order, seen = [], set()

        def visit(d, depth=0):
            if d["id"] in seen or depth > 64:
                return
            if d["parent_id"] and d["parent_id"] in by_id:
                visit(by_id[d["parent_id"]], depth + 1)
            seen.add(d["id"])
            order.append(d)

        for d in by_id.values():
            visit(d)
        new = []
        for d in order:
            if d["id"] in self.items:
                continue
            p = self.projects[d["project_id"]]
            parent = d["parent_id"] if d["parent_id"] in by_id else None
            if d["parent_id"] and not parent:
                self.r.flag(step, f"folder {d['id']} points at a missing parent; placed at the root")
            elif parent and by_id[parent]["deleted_at"] and not d["deleted_at"]:
                # Legacy hid live items inside deleted folders; surface them.
                self.r.flag(step, f"folder {d['id']} was live inside a deleted parent; placed at the root")
                parent = None
            new.append(Item(id=d["id"], project=p, parent_id=parent, kind=Item.FOLDER, name=(d["name"] or "Untitled")[:255],
                            imported_index=d.get("ref") or "", created_by=self._user(d["creator_id"]) or p.creator,
                            created_at=_aware(d["created_at"]), updated_at=_aware(d["updated_at"]) or _aware(d["created_at"]), deleted_at=_aware(d["deleted_at"])))
            self.items.add(d["id"])
        Item.objects.bulk_create(new, batch_size=1000)
        self.r.add(step, "folders", len(new))

        deleted_dirs = set(Item.all_objects.filter(kind=Item.FOLDER, deleted_at__isnull=False).values_list("id", flat=True)) if hasattr(Item, "all_objects") else set(Item.objects.filter(kind=Item.FOLDER, deleted_at__isnull=False).values_list("id", flat=True))
        types = self._doc_types()
        statuses = {"REVIEWED": "REVIEWED", "IN_PROGRESS": "IN_PROGRESS", "IN_REVIEW": "IN_PROGRESS"}
        new = []
        for d in self.stream("SELECT d.* FROM documents d JOIN projects p ON p.id = d.project_id WHERE true" + self.org_filter("p.organization_id"), self.p):
            if d["id"] in self.items or d["project_id"] not in self.projects:
                continue
            p = self.projects[d["project_id"]]
            parent = d["directory_id"] if d["directory_id"] in self.items else None
            if d["directory_id"] and not parent:
                self.r.flag(step, f"document {d['id']} points at a missing folder; placed at the root")
            elif parent and not d["deleted_at"] and parent in deleted_dirs:
                self.r.flag(step, f"document {d['id']} was live inside a deleted folder; placed at the root")
                parent = None
            if d["type"] and d["type"] not in types:
                self.r.add(step, "unknown document type")
            creator = self._user(d["creator_id"]) or p.creator
            new.append(Item(id=d["id"], project=p, parent_id=parent, kind=Item.FILE, name=(d["name"] or "Untitled")[:255],
                            imported_index=d.get("ref") or "", created_by=creator, document_type_id=types.get(d["type"] or ""),
                            object_key=d["object_key"] or "", size=d["file_size"], content_type=d["content_type"] or "",
                            uploaded_by=creator if d["object_key"] else None, uploaded_at=_aware(d["created_at"]) if d["object_key"] else None,
                            review_status=statuses.get(d["review_status"] or "", "TO_REVIEW"),
                            created_at=_aware(d["created_at"]), updated_at=_aware(d["updated_at"]) or _aware(d["created_at"]), deleted_at=_aware(d["deleted_at"])))
            self.items.add(d["id"])
        Item.objects.bulk_create(new, batch_size=1000)
        self.r.add(step, "files", len(new))

    def step_assignments(self):
        step = "assignments"
        self._load_projects()
        self.items = self.items or set(Item.objects.values_list("id", flat=True))
        have = set(Assignment.objects.values_list("item_id", "user_id"))
        new = []
        for a in self.stream("SELECT * FROM user_document_assignments WHERE deleted_at IS NULL"):
            key = (a["document_id"], a["user_id"])
            if key in have or a["document_id"] not in self.items or not self._user(a["user_id"]):
                continue
            p = self.projects.get(a["project_id"])
            by = self._user(a.get("assigned_by")) or (p.creator if p else None) or self._user(a["user_id"])
            new.append(Assignment(item_id=key[0], user_id=key[1], assigned_by=by, created_at=_aware(a["created_at"])))
            have.add(key)
        Assignment.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))

    def step_activity(self):
        step = "activity"
        self._load_projects()
        # Activity rows have no legacy id to match on, so they're copied on the
        # first run only; a delta run leaves them alone.
        legacy_projects = [r["id"] for r in self.rows("SELECT id FROM projects")]
        existing = Activity.objects.filter(project_id__in=legacy_projects).count()
        if existing:
            self.r.add(step, "already here", existing)
            return
        actions = {"uploaded": "uploaded", "viewed": "viewed", "downloaded": "downloaded", "deleted": "deleted", "restored": "restored"}
        new = []
        for a in self.stream("SELECT * FROM data_room_activity_entries WHERE true" + self.org_filter(), self.p):
            p = self.projects.get(a["project_id"])
            action = actions.get((a["action"] or "").lower())
            if not p or not action:
                self.r.add(step, "skipped")
                continue
            item = a["document_id"] or a["directory_id"]
            user = self._user(a["user_id"])
            new.append(Activity(project=p, action=action, item_id=item if item in self.items else None,
                                item_kind="file" if a["document_id"] else "folder", item_name=(a["document_name"] or a["directory_name"] or "")[:255],
                                duration_seconds=self._seconds(a["action_duration"]),
                                actor=user, actor_name=(user.name if user else "")[:255], actor_email=a["user_email"] or (user.email if user else ""),
                                created_at=_aware(a["action_timestamp"] or a["created_at"])))
        Activity.objects.bulk_create(new, batch_size=2000)
        self.r.add(step, "copied", len(new))

    @staticmethod
    def _seconds(ms):
        """Legacy view durations are milliseconds."""
        if not ms or ms < 0:
            return None
        return int(ms) // 1000 or None

    def step_permissions(self):
        """Per-person document grants have no direct equivalent (access is
        per team here), so each person with grants in a project gets a
        one-person team holding exactly those grants."""
        step = "permissions"
        self._load_projects()
        actions = {"read": ["view"], "view": ["view"], "edit": ["view", "download", "upload"], "full": ["view", "download", "upload", "manage"]}
        grants = defaultdict(list)
        for g in self.stream("SELECT * FROM data_room_item_permissions WHERE deleted_at IS NULL"):
            if g["project_id"] in self.projects and g["item_id"] in self.items and self._user(g["user_id"]):
                grants[(g["project_id"], g["user_id"])].append(g)
        teams = 0
        for (pid, uid), rows in grants.items():
            user = self._user(uid)
            name = f"{user.name} (individual access)"[:255]
            team, created = Team.objects.get_or_create(project_id=pid, name=name, defaults={"side": Side.NEUTRAL, "flags": []})
            teams += created
            TeamMember.objects.get_or_create(team=team, user_id=uid)
            by = self._user(rows[0]["granted_by"]) or self.projects[pid].creator
            for g in rows:
                ItemAccess.objects.update_or_create(item_id=g["item_id"], team=team, defaults={"actions": actions.get(g["permission_level"], ["view"]), "created_by": by})
            self.r.add(step, "grants", len(rows))
        self.r.add(step, "one-person teams", teams)

    # -- review ------------------------------------------------------------------------------------

    def step_project_templates(self):
        step = "project templates"
        self._load_projects()
        tids = set(Template.objects.values_list("id", flat=True))
        have = set(ProjectTemplate.objects.values_list("project_id", "template_id"))
        new = [ProjectTemplate(project_id=r["project_id"], template_id=r["template_id"])
               for r in self.rows("SELECT * FROM project_templates WHERE deleted_at IS NULL")
               if r["project_id"] in self.projects and r["template_id"] in tids and (r["project_id"], r["template_id"]) not in have]
        ProjectTemplate.objects.bulk_create(new, ignore_conflicts=True)
        self.r.add(step, "copied", len(new))

    def step_entities(self):
        """Parties to each project's deal. Ids are kept: ENTITY answers list them."""
        from apps.review.models import Entity

        step = "entities"
        self._load_projects()
        have = set(Entity.objects.values_list("id", flat=True))
        roles = {"ACTING_ALONE", "ACTING_AS_TRUSTEE"}
        regions = {"US", "UK", "AU", "OTHER"}
        new = []
        for e in self.rows("SELECT * FROM entities"):
            p = self.projects.get(e["project_id"])
            if e["id"] in have or p is None:
                continue
            new.append(Entity(
                id=e["id"], project=p, name=(e["name"] or "").strip()[:255] or "(unnamed)", title=(e.get("title") or "")[:255],
                kind="PERSON" if e["type"] == "PERSON" else "ORGANIZATION", acting_role=e["acting_role"] if e["acting_role"] in roles else "",
                reg_address=e["reg_address"] or "", region=e["region"] if e["region"] in regions else "OTHER",
                company_number=e["company_number"] or "", abn=e["abn"] or "", arbn=e["arbn"] or "", trust_name=e["trust_name"] or "",
                trust_abn=e["trust_abn"] or "", created_by=self._user(e["creator_id"]) or p.creator,
                created_at=_aware(e["created_at"]), deleted_at=_aware(e["deleted_at"]),
            ))
        Entity.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))

    def step_form_values(self):
        step = "answers"
        self._load_projects()
        qids = set(Question.objects.values_list("id", flat=True))
        collections = set(Question.objects.filter(type="COLLECTION").values_list("id", flat=True))
        have = set(FormValue.objects.filter(project_id__in=list(self.projects)).values_list("project_id", "item_id", "row", "question_id"))
        latest = {}
        for v in self.stream("SELECT * FROM form_values WHERE deleted_at IS NULL ORDER BY updated_at"):
            p = self.projects.get(v["project_id"])
            if not p:
                continue
            if v["question_id"] not in qids:
                self.r.add(step, "skipped (unknown question)")
                continue
            item = v["document_id"] if v["document_id"] in self.items else None
            if v["document_id"] and not item:
                self.r.add(step, "skipped (missing document)")
                continue
            key = (v["project_id"], item, self._row(v), v["question_id"])
            latest[key] = v  # the newest answer wins when legacy holds duplicates
        new = []
        for key, v in latest.items():
            if key in have:
                continue
            p = self.projects[key[0]]
            value = v["value"]
            if key[3] in collections and isinstance(value, dict):
                value = [x for x in value.get("items") or [] if isinstance(x, str)]  # legacy {items, keepEmpty}
            new.append(FormValue(project_id=key[0], item_id=key[1], row=key[2], question_id=key[3], value=value,
                                 user=self._user(v["user_id"]) or p.creator, created_at=_aware(v["created_at"])))
        FormValue.objects.bulk_create(new, batch_size=2000)
        self.r.add(step, "copied", len(new))

    @staticmethod
    def _row(v) -> str:
        """The collection row of an answer. Legacy refs read
        "project[/document][/collection row]/question" (web app formValueRef)."""
        parts = [x for x in (v["ref"] or "").split("/") if x]
        middle = parts[1:-1] if len(parts) > 2 else []
        if middle and v["document_id"] and middle[0] == v["document_id"]:
            middle = middle[1:]
        return middle[0][:40] if middle else ""

    def step_risks(self):
        step = "risks"
        self._load_projects()
        have = set(Risk.objects.values_list("id", flat=True))
        kis = {k.id: k for k in KeyIssue.objects.all()}
        cats = {c.lower(): c for c in RiskCategory.values}
        status = {"NEW": RiskStatus.OPEN, "INTERNAL_REVIEW": RiskStatus.IN_PROGRESS, "REVIEWED": RiskStatus.IN_PROGRESS,
                  "CLIENT_REVIEWED": RiskStatus.IN_PROGRESS, "CLIENT_APPROVED": RiskStatus.CLOSED}
        refs = defaultdict(int)
        for pid, ref in Risk.objects.values_list("project_id", "reference"):
            refs[pid] = max(refs[pid], ref)
        rows = self.rows("SELECT * FROM project_key_issues ORDER BY created_at")
        for r in rows:
            if r["reference"]:
                refs[r["project_id"]] = max(refs[r["project_id"]], r["reference"])
        new, owners, docs = [], [], []
        used = set(Risk.objects.values_list("project_id", "reference"))
        for r in rows:
            p = self.projects.get(r["project_id"])
            if not p or r["id"] in have:
                continue
            ref = r["reference"]
            if not ref or (r["project_id"], ref) in used:
                refs[r["project_id"]] += 1
                ref = refs[r["project_id"]]
            used.add((r["project_id"], ref))
            ki = kis.get(r["key_issue_id"])
            cat = (r["category"] or "").replace(" ", "_").lower()
            new.append(Risk(id=r["id"], project=p, reference=ref, key_issue=ki, scope=r["scope"] or "PROJECT", status=status.get(r["status"], RiskStatus.OPEN),
                            event=r["event"] or (ki.title if ki else ""), description=ki.content if ki else "", category=cats.get(cat, RiskCategory.OTHER if cat else ""),
                            causes=r["causes"] or "", controls=r["controls"] or "", consequences=r["consequences"] or "",
                            risk_level=(ki.risk_rating if ki else RiskRating.LOW), residual_risk=r["residual_risk"] or "",
                            max_possible_loss_currency=(r["maximum_possible_loss_currency"] or "")[:3], max_possible_loss=_dec(r["maximum_possible_loss_amount"]),
                            max_probable_loss_currency=(r["maximum_probable_loss_currency"] or "")[:3], max_probable_loss=_dec(r["maximum_probable_loss_amount"]),
                            tolerance=r["tolerance"] or "", key_risk_indicators=r["key_risk_indicators"] or "", critical_success_factors=r["critical_success_factors"] or "",
                            review_date=_date(r["review_date"]), insurance_types=list(r["type_of_insurance"] or []),
                            recommendation_title=ki.recommendation_title if ki else "", recommendation=ki.recommendation if ki else "",
                            created_by=self._user(r["owner_id"]) or p.creator, created_at=_aware(r["created_at"]), deleted_at=_aware(r["deleted_at"])))
            for uid in set((r["owners"] or []) + ([r["owner_id"]] if r["owner_id"] else [])):
                if self._user(uid):
                    owners.append((r["id"], uid))
            if r["document_id"] in self.items:
                docs.append((r["id"], r["document_id"]))
        Risk.objects.bulk_create(new)
        ids = {r.id for r in new}
        for r in self.rows("SELECT * FROM project_key_issue_documents WHERE deleted_at IS NULL"):
            if r["project_key_issue_id"] in ids and r["document_id"] in self.items:
                docs.append((r["project_key_issue_id"], r["document_id"]))
        Risk.owners.through.objects.bulk_create([Risk.owners.through(risk_id=a, user_id=b) for a, b in set(owners) if a in ids], ignore_conflicts=True)
        Risk.documents.through.objects.bulk_create([Risk.documents.through(risk_id=a, item_id=b) for a, b in set(docs)], ignore_conflicts=True)
        comments = [RiskComment(risk_id=c["project_key_issue_id"], user=self._user(c["commenter_id"]), body=c["comment"] or "", created_at=_aware(c["created_at"]))
                    for c in self.rows("SELECT * FROM project_key_issue_comments WHERE deleted_at IS NULL")
                    if c["project_key_issue_id"] in ids and self._user(c["commenter_id"])]
        RiskComment.objects.bulk_create(comments, ignore_conflicts=True)
        self.r.add(step, "copied", len(new))
        self.r.add(step, "comments", len(comments))

    # -- requests and vendors ------------------------------------------------------------------------

    def step_vendors(self):
        step = "vendors"
        orgs = {o.id: o for o in Organization.all_objects.all()}
        have = set(Vendor.objects.values_list("id", flat=True))
        new = []
        for v in self.rows("SELECT * FROM vendors WHERE true" + self.org_filter(), self.p):
            vid = f"lv{v['id']}"
            org = orgs.get(v["organization_id"])
            if vid in have or not org:
                continue
            user = self._user(v["user_id"])
            if not user:
                self.r.flag(step, f"vendor {v['id']} has no user (its name and email live there); skipped")
                continue
            new.append(Vendor(id=vid, organization=org, name=user.name, email=user.email, abn=v["abn"] or "", address=v["address"] or "",
                              contact_person=v["contact_person"] or "", goods_and_services=v["goods_and_services"] or "", category=v["category"] or "",
                              risk_level=(v["risk_level"] or "").upper() if (v["risk_level"] or "").upper() in ("LOW", "MEDIUM", "HIGH") else "",
                              is_supplier=bool(v.get("is_supplier")), created_by=org.owner, created_at=_aware(v["created_at"]), deleted_at=_aware(v["deleted_at"])))
        Vendor.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))

    def step_suppliers(self):
        """Supply chains. Legacy kept the chain twice (suppliers.parent_supplier_id and
        supplier_relationships); the column is what the app read, so it wins."""
        step = "suppliers"
        vendors = {v.id: v for v in Vendor.objects.all()}
        have = set(Supplier.objects.values_list("id", flat=True))
        rows = {r["id"]: r for r in self.rows("SELECT * FROM suppliers WHERE true" + self.org_filter(), self.p)}
        certs = defaultdict(list)
        for c in self.rows("SELECT supplier_id, certificate_type FROM supplier_certificates ORDER BY created_at"):
            if c["certificate_type"] in Certificate.values and c["certificate_type"] not in certs[c["supplier_id"]]:
                certs[c["supplier_id"]].append(c["certificate_type"])

        def root_of(r, depth=0):
            if r["root_vendor_id"]:
                return r["root_vendor_id"]
            parent = rows.get(r["parent_supplier_id"])
            return root_of(parent, depth + 1) if parent and depth < 64 else None

        new = []
        for sid, r in rows.items():
            key = f"ls{sid}"
            if key in have:
                continue
            root, own = vendors.get(f"lv{root_of(r)}"), vendors.get(f"lv{r['vendor_id']}")
            if root is None or own is None:
                self.r.flag(step, f"supplier {sid} ({r['name']}) has no vendor at the top of its chain; skipped")
                continue
            parent = r["parent_supplier_id"]
            if parent and (parent not in rows or rows[parent]["deleted_at"]):
                parent = None
            new.append(Supplier(
                id=key, organization_id=root.organization_id, root=root, vendor=own, parent_id=f"ls{parent}" if parent else None,
                name=r["name"], email=(r["email"] or "").strip().lower(), address=r["address"] or "", category=r["materials"] or "",
                goods=r["goods"] or "", workforce_size=r["workforce_size"] if (r["workforce_size"] or 0) >= 0 else None,
                certificates=certs.get(sid, []), created_by=root.created_by, created_at=_aware(r["created_at"]), deleted_at=_aware(r["deleted_at"]),
            ))
        Supplier.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))

    def step_rfis(self):
        step = "requests"
        self._load_projects()
        have = set(Rfi.objects.values_list("id", flat=True))
        cats = {}
        for c in Category.objects.filter(project__isnull=True):
            cats[c.id] = c.id
            cats[c.name.lower()] = c.id
        numbers = defaultdict(int)
        for pid, n in Rfi.objects.values_list("project_id", "number"):
            numbers[pid] = max(numbers[pid], n)
        rows = self.rows("SELECT * FROM rfis ORDER BY created_at")
        for r in rows:
            if r["number"]:
                numbers[r["project_id"]] = max(numbers[r["project_id"]], r["number"])
        used = set(Rfi.objects.values_list("project_id", "number"))
        statuses = {"NOT_STARTED", "IN_PROGRESS", "COMPLETED", "APPROVED"}
        vendor_of_user = {v.email.lower(): v.id for v in Vendor.objects.all()}
        new, links = [], []
        for r in rows:
            p = self.projects.get(r["project_id"])
            if not p or r["id"] in have:
                continue
            n = r["number"]
            if not n or (r["project_id"], n) in used:
                numbers[r["project_id"]] += 1
                n = numbers[r["project_id"]]
            used.add((r["project_id"], n))
            pr = (r["priority"] or "").upper()
            st = (r["status"] or "NOT_STARTED").upper()
            if st not in statuses:
                self.r.flag(step, f"request {r['id']} has status {r['status']}; set to In progress")
                st = "IN_PROGRESS"
            new.append(Rfi(id=r["id"], project=p, number=n, question=(r["title"] or "").strip() or "(no question)", details=r["description"] or "",
                           priority=pr if pr in ("LOW", "MEDIUM", "HIGH") else "", status=st, assessment_criteria=r["assessment_criteria"] or "",
                           meets_criteria=(r["accepted_answer_meets_criteria"] or "").upper() if (r["accepted_answer_meets_criteria"] or "").upper() in ("YES", "PARTIALLY", "NO") else "",
                           risk_rating=(r["accepted_answer_risk_rating"] or "").upper() if (r["accepted_answer_risk_rating"] or "").upper() in ("LOW", "MEDIUM", "HIGH") else "",
                           weight=r["accepted_answer_weight"], notes=r["accepted_answer_notes"] or "", recommendation=r["accepted_answer_recommendation"] or "",
                           created_by=self._user(r["created_by_id"]) or p.creator, created_at=_aware(r["created_at"]), deleted_at=_aware(r["deleted_at"]),
                           source_template_id=r.get("imported_from_template_id") if r.get("imported_from_template_id") in self._template_ids() else None))
            for c in _jsonlist(r["categories"]) + _jsonlist(r["subcategories"]):
                cid = cats.get(c) or cats.get(c.lower())
                if cid:
                    links.append((r["id"], cid))
        Rfi.objects.bulk_create(new, batch_size=1000)
        ids = {r.id for r in new}
        acc = {r["id"]: r["accepted_answer_id"] for r in rows if r["id"] in ids}
        Rfi.categories.through.objects.bulk_create([Rfi.categories.through(rfi_id=a, category_id=b) for a, b in set(links)], ignore_conflicts=True)
        Rfi.assignees.through.objects.bulk_create([Rfi.assignees.through(rfi_id=a["rfi_id"], user_id=a["user_id"])
                                                   for a in self.rows("SELECT * FROM rfi_assigned_users") if a["rfi_id"] in ids and self._user(a["user_id"])], ignore_conflicts=True)
        Rfi.followers.through.objects.bulk_create([Rfi.followers.through(rfi_id=r.id, user_id=r.created_by_id) for r in new], ignore_conflicts=True)
        Rfi.documents.through.objects.bulk_create([Rfi.documents.through(rfi_id=d["rfi_id"], item_id=d["document_id"])
                                                   for d in self.rows("SELECT * FROM rfi_related_documents WHERE deleted_at IS NULL") if d["rfi_id"] in ids and d["document_id"] in self.items], ignore_conflicts=True)
        resp = []
        for x in self.stream("SELECT * FROM rfi_responses ORDER BY created_at"):
            if x["rfi_id"] not in ids:
                continue
            author = self._user(x["respondent_id"])
            if not author:
                self.r.add(step, "answers skipped (missing author)")
                continue
            resp.append(Response(id=x["id"], rfi_id=x["rfi_id"], author=author, body=x["response"] or "", is_comment=bool(x["is_comment"]),
                                 visibility="PRIVATE" if (x["visibility"] or "").upper() == "PRIVATE" else "PUBLIC",
                                 created_at=_aware(x["created_at"]), deleted_at=_aware(x["deleted_at"])))
        Response.objects.bulk_create(resp, batch_size=2000)
        kept = {x.id for x in resp}
        for rid, aid in acc.items():
            if aid and aid in kept:
                Rfi.objects.filter(id=rid).update(accepted_answer_id=aid, approved_at=Rfi.objects.get(id=rid).updated_at)
        self.r.add(step, "copied", len(new))
        self.r.add(step, "answers", len(resp))

    # -- tasks -----------------------------------------------------------------------------------------

    def step_tasks(self):
        """Both legacy task tables: `tasks` (integer ids) and the older
        `todo_tasks`. Numbers are given per project in creation order."""
        step = "tasks"
        self._load_projects()
        have = set(Task.objects.values_list("id", flat=True))
        nums = defaultdict(int)
        for pid, n in Task.objects.values_list("project_id", "number"):
            nums[pid] = max(nums[pid], n)
        pri = {"LOW": "LOW", "MEDIUM": "MEDIUM", "HIGH": "HIGH", "P1": "URGENT", "P2": "HIGH", "P3": "MEDIUM", "P4": "LOW"}
        rows = [("t%s" % t["id"], t, False) for t in self.rows("SELECT * FROM tasks ORDER BY created_at")]
        rows += [(t["id"], t, True) for t in self.rows("SELECT * FROM todo_tasks ORDER BY created_at")]
        rows.sort(key=lambda x: x[1]["created_at"])
        new, pos = [], defaultdict(int)
        for tid, t, todo in rows:
            p = self.projects.get(t["project_id"])
            if not p or tid in have:
                continue
            nums[p.id] += 1
            status = t["status"]
            archived = status == "ARCHIVED" or (t["deleted_at"] is not None)
            status = "TODO" if status == "ARCHIVED" else status
            pos[(p.id, status)] += 1
            creator = self._user(t.get("creator_id")) or p.creator
            new.append(Task(id=tid[:32], project=p, number=nums[p.id], title=(t["title"] or "Untitled")[:300], description=t["description"] or "",
                            notes=t.get("notes") or "", status=status, priority=pri.get(t["priority"] or "", "MEDIUM"), due_date=_date(t["due_date"]),
                            position=pos[(p.id, status)], created_by=creator, created_at=_aware(t["created_at"]),
                            approved_at=_aware(t["updated_at"]) if status == "DONE" else None, approved_by=creator if status == "DONE" else None,
                            archived_at=_aware(t["deleted_at"] or t["updated_at"]) if archived else None))
        Task.objects.bulk_create(new)
        ids = {t.id for t in new}
        A, D, K, F = Task.assignees.through, Task.documents.through, Task.risks.through, Task.followers.through
        A.objects.bulk_create([A(task_id=f"t{a['task_id']}", user_id=a["user_id"]) for a in self.rows("SELECT * FROM task_assignees") if f"t{a['task_id']}" in ids and self._user(a["user_id"])], ignore_conflicts=True)
        D.objects.bulk_create([D(task_id=f"t{a['task_id']}", item_id=a["document_id"]) for a in self.rows("SELECT * FROM task_documents") if f"t{a['task_id']}" in ids and a["document_id"] in self.items], ignore_conflicts=True)
        risks = set(Risk.objects.values_list("id", flat=True))
        K.objects.bulk_create([K(task_id=f"t{a['task_id']}", risk_id=a["project_key_issue_id"]) for a in self.rows("SELECT * FROM task_key_issues") if f"t{a['task_id']}" in ids and a["project_key_issue_id"] in risks], ignore_conflicts=True)
        F.objects.bulk_create([F(task_id=t.id, user_id=t.created_by_id) for t in new], ignore_conflicts=True)
        TaskEvent.objects.bulk_create([TaskEvent(task=t, actor_id=t.created_by_id, kind="created", created_at=t.created_at) for t in new])
        comments = [TaskComment(id=c["id"], task_id=c["task_id"], author=self._user(c["user_id"]), body=c["comment"] or "", created_at=_aware(c["created_at"]), deleted_at=_aware(c["deleted_at"]))
                    for c in self.rows("SELECT * FROM todo_task_comments") if c["task_id"] in ids and self._user(c["user_id"])]
        TaskComment.objects.bulk_create(comments, ignore_conflicts=True)
        self.r.add(step, "copied", len(new))
        self.r.add(step, "comments", len(comments))

    def step_report_comments(self):
        step = "report comments"
        self._load_projects()
        tids = set(Template.objects.values_list("id", flat=True))
        have = set(ReportComment.objects.values_list("id", flat=True))
        new = []
        for c in self.stream("SELECT * FROM report_comments WHERE deleted_at IS NULL"):
            p = self.projects.get(c["project_id"])
            if not p or c["id"] in have or c["template_id"] not in tids or not self._user(c["commenter_id"]):
                continue
            new.append(ReportComment(id=c["id"], project=p, template_id=c["template_id"], item_id=c["document_id"] if c["document_id"] in self.items else None,
                                     user=self._user(c["commenter_id"]), body=c["comment"] or "", created_at=_aware(c["created_at"])))
        ReportComment.objects.bulk_create(new)
        self.r.add(step, "copied", len(new))

    # -- knowledge management -----------------------------------------------------------------------------

    def step_knowledge(self):
        """Set metadata, files and links. File bytes are copied by
        `relocate_objects`, which also reads each questionnaire set's latest
        spreadsheet into its questions."""
        step = "knowledge"
        self._load_projects()
        orgs = {o.id: o for o in Organization.all_objects.all()}
        far = timezone.now() + datetime.timedelta(days=36500)
        made = Counter()
        for kind, Model, files_table, fk, ver_table in (
            ("document", DocumentSet, "document_set_documents", "document_set_id", "document_set_versions"),
            ("questionnaire", QuestionnaireSet, "questionnaire_set_questionnaires", "questionnaire_set_id", "questionnaire_set_versions"),
        ):
            have = set(Model.objects.values_list("id", flat=True))
            table = "document_sets" if kind == "document" else "questionnaire_sets"
            for s in self.rows(f"SELECT * FROM {table} WHERE true" + self.org_filter(), self.p):
                sid = f"l{kind[0]}{s['id']}"
                org = orgs.get(s["organization_id"])
                if sid in have or not org:
                    continue
                creator = self._user(s["creator_id"]) or org.owner
                obj = Model.objects.create(id=sid, organization=org, name=s["name"] or "Untitled", description=s["description"] or "",
                                           review_date=_date(s["review_date"]), version=s["latest_version"] or 1, created_by=creator,
                                           created_at=_aware(s["created_at"]), deleted_at=_aware(s["deleted_at"]))
                obj.owners.add(creator)
                made[kind] += 1
                versions = {v["id"]: v["version"] for v in self.rows(f"SELECT * FROM {ver_table} WHERE {fk} = %(id)s", {"id": s["id"]})}
                files = self.rows(f"SELECT * FROM {files_table} WHERE {fk} = %(id)s ORDER BY created_at", {"id": s["id"]})
                if kind == "document":
                    latest = s["latest_version"] or max(versions.values(), default=1)
                    for f in files:
                        v = versions.get(f["document_set_version_id"], 1)
                        DocumentSetFile.objects.create(
                            set=obj, name=f["name"] or "file", object_key=f["object_key"] or "", size=f["file_size"] or 0,
                            content_type=f["content_type"] or "application/octet-stream", version=v, uploaded_by=self._user(f["creator_id"]) or creator,
                            created_at=_aware(f["created_at"]), expires_at=far, completed_at=_aware(f["created_at"]),
                            replaced_at=None if v >= latest else _aware(f["updated_at"]), deleted_at=_aware(f["deleted_at"]))
                else:
                    live = [f for f in files if f["deleted_at"] is None]
                    if live:
                        obj.source_name = (live[-1]["name"] or "")[:255]
                        obj.source_key = live[-1]["object_key"] or ""
                        obj.save(update_fields=["source_name", "source_key"])
                        self.r.flag(step, f"questionnaire set {sid}: questions are read from “{obj.source_name}” by relocate_objects")
        self.r.add(step, "document sets", made["document"])
        self.r.add(step, "questionnaire sets", made["questionnaire"])

        sets = {s.id: s for s in DocumentSet.objects.all()}
        folder_of = {}
        for d in self.rows("SELECT project_id, source_document_set_id, directory_id FROM documents WHERE source_document_set_id IS NOT NULL AND deleted_at IS NULL"):
            folder_of[(d["project_id"], f"ld{d['source_document_set_id']}")] = d["directory_id"]
        links = 0
        for l in self.rows("SELECT * FROM project_document_sets WHERE deleted_at IS NULL"):
            sid = f"ld{l['document_set_id']}"
            p = self.projects.get(l["project_id"])
            if not p or sid not in sets or DocumentSetLink.objects.filter(set_id=sid, project=p, detached_at__isnull=True).exists():
                continue
            folder = folder_of.get((p.id, sid))
            DocumentSetLink.objects.create(set_id=sid, project=p, folder_id=folder if folder in self.items else None,
                                           version=l["document_set_version_number"] or 1, attached_by=self._user(l["creator_id"]) or p.creator,
                                           attached_at=_aware(l["created_at"]))
            links += 1
        qsets = set(QuestionnaireSet.objects.values_list("id", flat=True))
        for l in self.rows("SELECT q.*, (SELECT count(*) FROM rfis r WHERE r.project_id = q.project_id AND r.source_questionnaire_set_id = q.questionnaire_set_id) AS n FROM project_questionnaire_sets q WHERE q.deleted_at IS NULL"):
            sid = f"lq{l['questionnaire_set_id']}"
            p = self.projects.get(l["project_id"])
            if not p or sid not in qsets or QuestionnaireSetLink.objects.filter(set_id=sid, project=p).exists():
                continue
            QuestionnaireSetLink.objects.create(set_id=sid, project=p, version=l["questionnaire_set_version_number"] or 1, created=l["n"] or 0,
                                                attached_by=self._user(l["creator_id"]) or p.creator, attached_at=_aware(l["created_at"]))
            links += 1
        self.r.add(step, "links", links)

    # -- counters ---------------------------------------------------------------------------------------------

    def step_submissions(self):
        """Which questionnaire set each request came from, and the questionnaires vendors
        marked as submitted."""
        from apps.knowledge.models import QuestionnaireSet
        from apps.rfi.models import Submission

        step = "submissions"
        sets = set(QuestionnaireSet.objects.values_list("id", flat=True))
        linked = 0
        by_set = defaultdict(list)
        for r in self.stream("SELECT id, source_questionnaire_set_id FROM rfis WHERE source_questionnaire_set_id IS NOT NULL"):
            sid = f"lq{r['source_questionnaire_set_id']}"
            if sid in sets:
                by_set[sid].append(r["id"])
        for sid, ids in by_set.items():
            linked += Rfi.objects.filter(id__in=ids, source_set__isnull=True).update(source_set_id=sid)
        self.r.add(step, "requests linked to their questionnaire set", linked)
        self._load_projects()
        have = set(Submission.objects.values_list("project_id", "user_id", "source_set_id", "source_template_id"))
        new = []
        rows = [(r, f"lq{r['questionnaire_set_id']}", None) for r in self.rows("SELECT * FROM user_project_questionnaire_sets WHERE status = 'SUBMITTED'")]
        rows += [(r, None, r["template_id"]) for r in self.rows("SELECT * FROM user_project_rfi_report_templates WHERE status = 'SUBMITTED'")]
        for r, set_id, tpl_id in rows:
            if r["project_id"] not in self.projects or not self._user(r["user_id"]):
                continue
            if (set_id and set_id not in sets) or (tpl_id and tpl_id not in self._template_ids()):
                self.r.add(step, "skipped (questionnaire no longer exists)")
                continue
            key = (r["project_id"], r["user_id"], set_id, tpl_id)
            if key in have:
                continue
            have.add(key)
            new.append(Submission(project_id=key[0], user_id=key[1], source_set_id=set_id, source_template_id=tpl_id,
                                  submitted_at=_aware(r["submitted_at"] or r["updated_at"])))
        Submission.objects.bulk_create(new)
        self.r.add(step, "submissions copied", len(new))

    def step_counters(self):
        """Numbers continue after the highest migrated one, never reuse it."""
        for model, Counter_, field_ in ((Rfi, RfiCounter, "number"), (Risk, RiskCounter, "reference"), (Task, TaskCounter, "number")):
            from django.db.models import Max

            for row in model.objects.values("project_id").annotate(m=Max(field_)):
                c, _ = Counter_.objects.get_or_create(project_id=row["project_id"])
                if c.last < row["m"]:
                    c.last = row["m"]
                    c.save(update_fields=["last"])
        self.r.add("counters", "set", 1)

    # -- verification ------------------------------------------------------------------------------------------

    def step_verify(self):
        """Legacy row counts beside this platform's, per kind of record. A
        gap is expected only where the report already explains it."""
        checks = [
            ("people", "SELECT count(*) n FROM users", User.objects.count()),
            ("organizations", "SELECT count(*) n FROM organizations", Organization.all_objects.count()),
            ("projects", "SELECT count(*) n FROM projects", Project.all_objects.count()),
            ("folders", "SELECT count(*) n FROM data_room_directories", Item.objects.filter(kind=Item.FOLDER).count()),
            ("files", "SELECT count(*) n FROM documents", Item.objects.filter(kind=Item.FILE).count()),
            ("requests", "SELECT count(*) n FROM rfis", Rfi.objects.count()),
            ("answers to requests", "SELECT count(*) n FROM rfi_responses", Response.objects.count()),
            ("risks", "SELECT count(*) n FROM project_key_issues", Risk.objects.count()),
            ("suppliers", "SELECT count(*) n FROM suppliers", Supplier.objects.count()),
            ("tasks", "SELECT (SELECT count(*) FROM tasks) + (SELECT count(*) FROM todo_tasks) n", Task.objects.count()),
        ]
        if self.only_org:
            self.r.add("verify", "skipped for a single organization")
            return
        for label, sql, here in checks:
            there = self.rows(sql)[0]["n"]
            self.r.compared.append((label, there, here))
            if here < there:
                self.r.flag("verify", f"{label}: {there - here} legacy rows are not here (see the steps above for why)")
