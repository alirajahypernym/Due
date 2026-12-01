"""The legacy migrator, run against a database with production's v0.0.28
schema (apps/legacy/fixtures) and rows shaped like production's."""

import datetime
import json
from pathlib import Path

import bcrypt
import psycopg
import pytest
from django.conf import settings
from django.contrib.auth import authenticate
from django.test import RequestFactory

from apps.accounts.models import NotificationSettings, User
from apps.dataroom.models import Activity, Assignment, Item, ItemAccess
from apps.knowledge.models import DocumentSet, DocumentSetFile, DocumentSetLink, QuestionnaireSet
from apps.legacy.migrator import Migrator
from apps.orgs.models import Membership, Organization, Plan
from apps.projects.models import ALL_FLAGS, Project, Team, TeamMember
from apps.reports.models import ReportComment
from apps.review.models import FormValue, Question, Risk, RiskCounter, Template
from apps.rfi.models import Supplier, Counter, Response, Rfi, Vendor
from apps.tasks.models import Task, TaskComment

SCHEMA = Path(settings.BASE_DIR) / "apps" / "legacy" / "fixtures" / "legacy_schema_v0.0.28.sql"
SRC_DB = "test_due_legacy_src"
PW = "correct horse battery"
T0 = datetime.datetime(2025, 3, 1, 9, 0, tzinfo=datetime.UTC)


def _admin_dsn(db="postgres"):
    d = settings.DATABASES["default"]
    return f"postgresql://{d['USER']}:{d['PASSWORD']}@{d['HOST']}:{d['PORT']}/{db}"


def ins(cur, table, **row):
    cols = ", ".join(f'"{c}"' for c in row)
    vals = ", ".join(["%s"] * len(row))
    jsonb = {"categories", "subcategories", "suggestion_conditions", "pages", "theme", "content"}
    cur.execute(f'INSERT INTO "{table}" ({cols}) VALUES ({vals})', [json.dumps(v) if k in jsonb else v for k, v in row.items()])


def seed(cur, q_sys, t_sys, doc_type, cat_id, ki_sys):
    h = bcrypt.hashpw(PW.encode(), bcrypt.gensalt(4)).decode()
    ts = dict(created_at=T0, updated_at=T0)
    ins(cur, "users", id="u-owner-000000000001", name="Olivia Owner", email="Olivia@Example.com", password_hash=h, active_status="ACTIVE", email_confirmed=True, role="USER", **ts)
    ins(cur, "users", id="u-member-00000000002", name="Max Member", email="max@example.com", password_hash=h, active_status="ACTIVE", email_confirmed=True, role="USER", **ts)
    ins(cur, "users", id="u-client-00000000003", name="Cleo Client", email="cleo@client.example", password_hash=h, active_status="ACTIVE", email_confirmed=True, role="USER", **ts)
    ins(cur, "users", id="u-invited-0000000004", name="Ivy Invited", email="ivy@example.com", password_hash="", active_status="INVITED", email_confirmed=False, role="USER", **ts)
    ins(cur, "users", id="u-dupe-0000000000005", name="Olivia Again", email="olivia@example.com", password_hash=h, active_status="ACTIVE", email_confirmed=True, role="USER", **ts)
    ins(cur, "users", id="u-former-00000000006", name="Fred Former", email="fred@example.com", password_hash=h, active_status="ACTIVE", email_confirmed=True, role="USER", **ts)
    ins(cur, "users", id="0f6a3c9e-3a8b-4a59-8f53-5c6f0f9c1d2e", name="Uma Uuid", email="uma@vendor.example", password_hash=h, active_status="ACTIVE", email_confirmed=True, role="USER", **ts)
    # System rows production already holds (same ids as this platform's library).
    ins(cur, "questions", id=q_sys, type="SHORT_TEXT", question="System question", description="", system_question=True, scope="DOCUMENT_REVIEW", **ts)
    ins(cur, "templates", id=t_sys, name="System review", content={}, system_template=True, priority=0, slug="system-review", version=2, pages=[], **ts)
    ins(cur, "key_issues", id=ki_sys, title="Change of control", content="Consent needed", recommendation_title="RFI", recommendation="Ask", risk_rating="MEDIUM", system_key_issue=True, suggestion_conditions=[], **ts)
    cur.execute("INSERT INTO document_types (id, name, display_name, created_at, updated_at) VALUES (%s, 'LEASE', 'Lease', %s, %s)", [doc_type, T0, T0])
    ins(cur, "user_notification_settings", id="ns1", alert_level="mentions", alert_methods=["EMAIL"], own_activity_alerts=True, user_id="u-member-00000000002")

    ins(cur, "organizations", id="org-metis-0000000001", name="Metis", slug="metis", owner_id="u-owner-000000000001", pricing_plan="TRIAL", num_seats=3, max_num_seats=10, **ts)
    for uid, role in (("u-owner-000000000001", "OWNER"), ("u-member-00000000002", "MEMBER"), ("u-client-00000000003", "CLIENT"), ("0f6a3c9e-3a8b-4a59-8f53-5c6f0f9c1d2e", "VENDOR")):
        ins(cur, "user_organization_roles", user_id=uid, organization_id="org-metis-0000000001", role=role, **ts)

    ins(cur, "projects", id="p-atlas-000000000001", name="Atlas", slug="atlas", transaction_type="SHARE_SALE", creator_id="u-owner-000000000001", organization_id="org-metis-0000000001", due_date=T0 + datetime.timedelta(days=90), **ts)
    for rid, name, disp, level in (("r1", "MANAGER", "Owner", "full_access"), ("r2", "REVIEWER_BUY_SIDE", "Reviewer Buy-side", "view_only"), ("r3", "CLIENT_SELL_SIDE", "Client Sell-side", "edit")):
        ins(cur, "project_roles", id=rid, name=name, display_name=disp, project_id="p-atlas-000000000001", access_level=level, **ts)
    for uid, role in (("u-owner-000000000001", "MANAGER"), ("u-member-00000000002", "REVIEWER_BUY_SIDE"), ("u-client-00000000003", "CLIENT_SELL_SIDE"), ("u-former-00000000006", "REVIEWER_BUY_SIDE")):
        ins(cur, "user_project_roles", user_id=uid, project_id="p-atlas-000000000001", role=role, **ts)

    org = dict(project_id="p-atlas-000000000001", organization_id="org-metis-0000000001")
    ins(cur, "data_room_directories", id="d-corp-0000000000001", name="Corporate", parent_id=None, creator_id="u-owner-000000000001", ref="1", **org, **ts)
    ins(cur, "data_room_directories", id="d-leases-00000000002", name="Leases", parent_id="d-corp-0000000000001", creator_id="u-owner-000000000001", **org, **ts)
    ins(cur, "data_room_directories", id="d-gone-0000000000099", name="Deleted folder", parent_id=None, creator_id="u-owner-000000000001", deleted_at=T0, created_at=T0, updated_at=T0, **org)
    ins(cur, "data_room_directories", id="d-orphan-00000000003", name="Lost", parent_id="d-gone-0000000000099", creator_id="u-owner-000000000001", **org, **ts)
    ins(cur, "documents", id="doc-lease-0000000001", name="Lease.pdf", type=doc_type, object_key="org/p/lease.pdf", file_size=1234, content_type="application/pdf",
        creator_id="u-member-00000000002", project_id="p-atlas-000000000001", directory_id="d-leases-00000000002", review_status="REVIEWED", **ts)
    ins(cur, "documents", id="doc-old-000000000002", name="Old.pdf", type="", object_key="org/p/old.pdf", file_size=10, content_type="application/pdf",
        creator_id="u-owner-000000000001", project_id="p-atlas-000000000001", directory_id=None, review_status="TO_BE_REVIEWED", deleted_at=T0, created_at=T0, updated_at=T0)
    ins(cur, "user_document_assignments", user_id="u-member-00000000002", document_id="doc-lease-0000000001", assignment="REVIEWER", project_id="p-atlas-000000000001", **ts)
    ins(cur, "data_room_item_permissions", id="g1", item_id="d-corp-0000000000001", item_type="directory", user_id="u-client-00000000003", permission_level="read", granted_by="u-owner-000000000001", **org, granted_at=T0, **ts)
    ins(cur, "data_room_activity_entries", id="a1", user_id="u-client-00000000003", user_email="cleo@client.example", document_id="doc-lease-0000000001", document_name="Lease.pdf",
        action="viewed", action_timestamp=T0.replace(tzinfo=None), action_duration=42500, created_at=T0.replace(tzinfo=None), **org, project_name="Atlas")

    ins(cur, "questions", id="q-custom-00000000001", type="SINGLE_CHOICE", question="Is the lease assignable?", description="", system_question=False,
        creator_id="u-owner-000000000001", organization_id="org-metis-0000000001", scope="DOCUMENT_REVIEW", **ts)
    ins(cur, "question_choices", id="c1", name="Yes", description="", order=0, other=False, question_id="q-custom-00000000001", **ts)
    ins(cur, "form_values", id="f1", ref=f"p-atlas-000000000001/doc-lease-0000000001/{q_sys}x", value=json.dumps("First answer"), user_id="u-member-00000000002", question_id=q_sys, project_id="p-atlas-000000000001", document_id="doc-lease-0000000001", created_at=T0, updated_at=T0)
    ins(cur, "form_values", id="f2", ref=f"p-atlas-000000000001/doc-lease-0000000001/{q_sys}", value=json.dumps("Newer answer"), user_id="u-member-00000000002", question_id=q_sys, project_id="p-atlas-000000000001", document_id="doc-lease-0000000001", created_at=T0, updated_at=T0 + datetime.timedelta(hours=1))
    ins(cur, "form_values", id="f3", ref="p-atlas-000000000001/doc-lease-0000000001/row-1/q-custom-00000000001", value=json.dumps("Yes"), user_id="u-member-00000000002", question_id="q-custom-00000000001", project_id="p-atlas-000000000001", document_id="doc-lease-0000000001", **ts)
    ins(cur, "project_templates", project_id="p-atlas-000000000001", template_id=t_sys, **ts)
    ins(cur, "report_comments", id="rc1", comment="Check clause 4", template_id=t_sys, document_id="doc-lease-0000000001", project_id="p-atlas-000000000001", commenter_id="u-owner-000000000001", **ts)

    cur.execute("""INSERT INTO project_key_issues (id, status, key_issue_id, project_id, owner_id, scope, reference, event, category, maximum_possible_loss_amount,
                   maximum_possible_loss_currency, owners, type_of_insurance, created_at, updated_at)
                   VALUES ('ki-1', 'INTERNAL_REVIEW', %s, 'p-atlas-000000000001', 'u-owner-000000000001', 'PROJECT', 3, 'Change of control', 'Financial', '1,250,000', 'AUD',
                   ARRAY['u-member-00000000002'], ARRAY['Cyber'], %s, %s)""", [ki_sys, T0, T0])
    ins(cur, "project_key_issue_comments", id="kc1", comment="Raised with the seller", project_key_issue_id="ki-1", project_id="p-atlas-000000000001", commenter_id="u-member-00000000002", **ts)

    ins(cur, "vendors", id=7, user_id="0f6a3c9e-3a8b-4a59-8f53-5c6f0f9c1d2e", abn="123", address="", category="Logistics", risk_level="high", is_supplier=True, organization_id="org-metis-0000000001", contact_person="Uma", goods_and_services="Freight", **ts)
    ins(cur, "entities", id="ent-acme-0001", name="Acme Pty Ltd", type="ORGANIZATION", acting_role="ACTING_AS_TRUSTEE", reg_address="1 George St", region="AU",
        abn="51824753556", trust_name="Acme Trust", creator_id="u-owner-000000000001", project_id="p-atlas-000000000001", **ts)
    ins(cur, "vendors", id=8, user_id="u-client-00000000003", abn="", is_supplier=False, organization_id="org-metis-0000000001", **ts)
    ins(cur, "suppliers", id=1, vendor_id=7, root_vendor_id=8, name="Uma Freight", email="Uma@Vendor.example", materials="Logistics", goods="Trucks", workforce_size=40, organization_id="org-metis-0000000001", user_id="0f6a3c9e-3a8b-4a59-8f53-5c6f0f9c1d2e", **ts)
    ins(cur, "suppliers", id=2, vendor_id=7, root_vendor_id=0, parent_supplier_id=1, name="Sub Freight", email="sub@vendor.example", organization_id="org-metis-0000000001", **ts)
    ins(cur, "supplier_certificates", id=1, supplier_id=1, certificate_type="ISO_9001", created_at=T0)
    ins(cur, "supplier_certificates", id=2, supplier_id=1, certificate_type="BOGUS", created_at=T0)
    ins(cur, "rfis", id="rfi-1", title="Send the leases", description="All of them", status="APPROVED", created_by_id="u-owner-000000000001", categories=[cat_id], subcategories=[],
        number=5, priority="HIGH", accepted_answer_id="resp-1", **org, **ts)
    ins(cur, "rfis", id="rfi-2", title="  ", description="", status="WEIRD", created_by_id="u-owner-000000000001", categories=["Financial Information"], subcategories=[], number=5, priority="", **org, **ts)
    ins(cur, "rfi_responses", id="resp-1", rfi_id="rfi-1", respondent_id="u-client-00000000003", response="Uploaded", visibility="PUBLIC", is_comment=False, **ts)
    ins(cur, "rfi_responses", id="resp-2", rfi_id="rfi-1", respondent_id="u-owner-000000000001", response="Internal note", visibility="PRIVATE", is_comment=True, **ts)
    ins(cur, "rfi_assigned_users", rfi_id="rfi-1", user_id="u-client-00000000003")
    ins(cur, "rfi_related_documents", id="rd1", rfi_id="rfi-1", document_id="doc-lease-0000000001", **ts)

    ins(cur, "tasks", id=11, title="Chase consents", description="", priority="HIGH", status="IN_PROGRESS", due_date=(T0 + datetime.timedelta(days=5)).replace(tzinfo=None), project_id="p-atlas-000000000001", notes="", **ts)
    ins(cur, "task_assignees", task_id=11, user_id="u-member-00000000002")
    ins(cur, "task_documents", task_id=11, document_id="doc-lease-0000000001")
    ins(cur, "task_key_issues", task_id=11, project_key_issue_id="ki-1")
    ins(cur, "todo_tasks", id="todo-1", title="Old todo", description="", status="DONE", priority="P1", creator_id="u-member-00000000002", project_id="p-atlas-000000000001",
        organization_id="org-metis-0000000001", created_at=T0 - datetime.timedelta(days=1), updated_at=T0)
    ins(cur, "todo_task_comments", id="tc1", comment="Done", user_id="u-member-00000000002", task_id="todo-1", **ts)

    cur.execute("INSERT INTO document_sets (id, name, description, documents_count, latest_version, organization_id, creator_id, created_at, updated_at) VALUES (3, 'Policies', '', 2, 2, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s)", [T0, T0])
    cur.execute("INSERT INTO document_set_versions (id, version, document_set_id, organization_id, creator_id, created_at, updated_at) VALUES (31, 1, 3, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s), (32, 2, 3, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s)", [T0, T0, T0, T0])
    cur.execute("""INSERT INTO document_set_documents (id, name, description, object_key, file_size, content_type, extension, document_set_id, organization_id, creator_id, created_at, updated_at, document_set_version_id)
                   VALUES (301, 'Privacy.pdf', '', 'ks/privacy-v1.pdf', 5, 'application/pdf', 'pdf', 3, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s, 31),
                          (302, 'Privacy.pdf', '', 'ks/privacy-v2.pdf', 6, 'application/pdf', 'pdf', 3, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s, 32)""", [T0, T0, T0, T0])
    cur.execute("INSERT INTO project_document_sets (project_id, document_set_id, creator_id, organization_id, created_at, updated_at, document_set_version_id, document_set_version_number) VALUES ('p-atlas-000000000001', 3, 'u-owner-000000000001', 'org-metis-0000000001', %s, %s, 31, 1)", [T0, T0])
    cur.execute("INSERT INTO questionnaire_sets (id, name, description, questionnaires_count, latest_version, organization_id, creator_id, created_at, updated_at) VALUES (4, 'SAQ', '', 1, 1, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s)", [T0, T0])
    cur.execute("INSERT INTO questionnaire_set_versions (id, version, questionnaire_set_id, organization_id, creator_id, created_at, updated_at) VALUES (41, 1, 4, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s)", [T0, T0])
    cur.execute("UPDATE rfis SET source_questionnaire_set_id = 4 WHERE id = 'rfi-2'")
    ins(cur, "user_project_questionnaire_sets", id="ups-1", project_id="p-atlas-000000000001", organization_id="org-metis-0000000001", questionnaire_set_id=4, user_id="u-client-00000000003", status="SUBMITTED", submitted_at=T0.replace(tzinfo=None), created_at=T0.replace(tzinfo=None), updated_at=T0.replace(tzinfo=None))
    cur.execute("""INSERT INTO questionnaire_set_questionnaires (id, name, description, object_key, file_size, content_type, extension, questionnaire_set_id, organization_id, creator_id, created_at, updated_at, questionnaire_set_version_id)
                   VALUES (401, 'saq.xlsx', '', 'ks/saq.xlsx', 100, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx', 4, 'org-metis-0000000001', 'u-owner-000000000001', %s, %s, 41)""", [T0, T0])


@pytest.fixture
def legacy(db):
    from apps.dataroom.models import DocumentType
    from apps.rfi.models import Category

    q_sys = Question.objects.filter(system=True, type="SHORT_TEXT", scope="DOCUMENT_REVIEW").values_list("id", flat=True).first()
    t_sys = Template.objects.filter(system=True, kind="REVIEW").values_list("id", flat=True).first()
    doc_type = DocumentType.objects.values_list("id", flat=True).first()
    from apps.review.models import KeyIssue

    ki_sys = KeyIssue.objects.filter(system=True, risk_rating="MEDIUM").values_list("id", flat=True).first()
    cat = Category.objects.filter(parent__isnull=True, name="Legal & Regulatory").values_list("id", flat=True).first()
    with psycopg.connect(_admin_dsn(), autocommit=True) as c:
        c.execute(f'DROP DATABASE IF EXISTS "{SRC_DB}"')
        c.execute(f'CREATE DATABASE "{SRC_DB}"')
    with psycopg.connect(_admin_dsn(SRC_DB), autocommit=True) as c:
        c.execute(SCHEMA.read_text())
    with psycopg.connect(_admin_dsn(SRC_DB)) as c, c.cursor() as cur:
        seed(cur, q_sys, t_sys, doc_type, cat, ki_sys)
    yield {"dsn": _admin_dsn(SRC_DB), "q_sys": q_sys, "t_sys": t_sys, "doc_type": doc_type, "cat": cat}
    with psycopg.connect(_admin_dsn(), autocommit=True) as c:
        c.execute(f'DROP DATABASE IF EXISTS "{SRC_DB}" WITH (FORCE)')


def migrate(dsn):
    with Migrator(dsn) as m:
        return m.run()


def test_full_migration_keeps_ids_and_meaning(legacy):
    report = migrate(legacy["dsn"])
    text = report.as_text()

    # People: ids kept, emails lower-cased, a case-only duplicate flagged, a UUID id fits.
    owner = User.objects.get(id="u-owner-000000000001")
    assert owner.email == "olivia@example.com" and owner.is_verified
    assert not User.objects.filter(id="u-dupe-0000000000005").exists() and "shares the email" in text
    assert User.objects.filter(id="0f6a3c9e-3a8b-4a59-8f53-5c6f0f9c1d2e").exists()
    assert not User.objects.get(id="u-invited-0000000004").has_usable_password()
    ns = NotificationSettings.objects.get(user_id="u-member-00000000002")
    assert ns.level == "mentions" and ns.email and ns.own_activity

    # Legacy bcrypt passwords still sign in, and are upgraded to Argon2 on first use.
    assert authenticate(RequestFactory().post("/"), email="olivia@example.com", password=PW) is not None
    owner.refresh_from_db()
    assert owner.password.startswith("argon2")
    assert authenticate(RequestFactory().post("/"), email="max@example.com", password="wrong") is None

    org = Organization.objects.get(id="org-metis-0000000001")
    assert org.plan == Plan.TRIAL and org.trial_ends_at == T0 + datetime.timedelta(days=30) and org.max_seats == 10
    assert Membership.objects.filter(organization=org).count() == 4

    p = Project.objects.get(id="p-atlas-000000000001")
    assert p.slug == "atlas" and p.transaction_type == "SHARE_SALE" and p.kind == "MA" and p.target_date == (T0 + datetime.timedelta(days=90)).date()
    managers = Team.objects.get(project=p, is_managers=True)
    assert managers.name == "Managers" and set(managers.flags) == set(ALL_FLAGS)
    assert Team.objects.get(project=p, name="Reviewer Buy-side").side == "BUY"
    assert Team.objects.get(project=p, name="Client Sell-side").flags == ["createRFIs"]
    assert TeamMember.objects.filter(team__project=p).count() == 4  # three roles + one individual-access team
    # Someone who left the organization keeps no team seat, so a later invitation grants nothing.
    assert not TeamMember.objects.filter(user_id="u-former-00000000006").exists() and "no longer in the organization" in text

    # Data room: tree kept, orphan placed at the root, deleted file stays deleted.
    leases = Item.objects.get(id="d-leases-00000000002")
    assert leases.parent_id == "d-corp-0000000000001"
    assert Item.objects.get(id="d-orphan-00000000003").parent_id is None and "deleted parent" in text
    lease = Item.objects.get(id="doc-lease-0000000001")
    assert lease.parent_id == leases.id and lease.object_key == "org/p/lease.pdf" and lease.review_status == "REVIEWED" and lease.document_type_id == legacy["doc_type"]
    assert Item.objects.get(id="doc-old-000000000002").deleted_at is not None
    assert Assignment.objects.filter(item=lease, user_id="u-member-00000000002").exists()
    grant = ItemAccess.objects.get(item_id="d-corp-0000000000001")
    assert grant.team.name == "Cleo Client (individual access)" and grant.actions == ["view"]
    act = Activity.objects.get(project=p)
    assert act.action == "viewed" and act.duration_seconds == 42 and act.item_id == lease.id

    # Answers: the newest duplicate wins; custom questions come along.
    fv = FormValue.objects.get(project=p, item=lease, question_id=legacy["q_sys"])
    assert fv.value == "Newer answer"
    assert FormValue.objects.get(question_id="q-custom-00000000001").row == "row-1"
    assert Question.objects.get(id="q-custom-00000000001").choices.count() == 1

    risk = Risk.objects.get(id="ki-1")
    assert risk.risk_level == "MEDIUM" and risk.event == "Change of control" and risk.recommendation_title == risk.key_issue.recommendation_title
    assert risk.reference == 3 and risk.status == "IN_PROGRESS" and risk.category == "FINANCIAL" and str(risk.max_possible_loss) == "1250000.00"
    assert risk.owners.count() == 2 and risk.comments.count() == 1 and risk.insurance_types == ["Cyber"]
    assert RiskCounter.objects.get(project=p).last == 3

    v = Vendor.objects.get(id="lv7")
    assert v.name == "Uma Uuid" and v.risk_level == "HIGH" and v.is_supplier

    from apps.review.models import Entity
    ent = Entity.objects.get(id="ent-acme-0001")
    assert ent.kind == "ORGANIZATION" and ent.acting_role == "ACTING_AS_TRUSTEE" and ent.trust_name == "Acme Trust" and ent.project_id == p.id

    # Supply chains: the chain kept, the top found through the parent, unknown certificates dropped.
    s1, s2 = Supplier.objects.get(id="ls1"), Supplier.objects.get(id="ls2")
    assert s1.root_id == "lv8" and s1.vendor_id == "lv7" and s1.certificates == ["ISO_9001"] and s1.email == "uma@vendor.example" and s1.category == "Logistics"
    assert s2.parent_id == "ls1" and s2.root_id == "lv8"

    r1, r2 = Rfi.objects.get(id="rfi-1"), Rfi.objects.get(id="rfi-2")
    assert r1.number == 5 and r1.status == "APPROVED" and r1.accepted_answer_id == "resp-1" and r1.categories.filter(id=legacy["cat"]).exists()
    assert r2.number == 6 and r2.status == "IN_PROGRESS" and r2.question == "(no question)" and r2.categories.filter(name="Financial Information").exists()
    assert Response.objects.get(id="resp-2").visibility == "PRIVATE"
    assert r1.documents.filter(id=lease.id).exists() and r1.assignees.filter(id="u-client-00000000003").exists()
    assert Counter.objects.get(project=p).last == 6

    tasks = {t.id: t for t in Task.objects.filter(project=p)}
    assert tasks["todo-1"].number == 1 and tasks["todo-1"].priority == "URGENT" and tasks["todo-1"].status == "DONE"
    t11 = tasks["t11"]
    assert t11.number == 2 and t11.assignees.count() == 1 and t11.documents.count() == 1 and t11.risks.count() == 1
    assert TaskComment.objects.filter(task_id="todo-1").count() == 1

    assert ReportComment.objects.filter(project=p, item=lease).count() == 1

    ds = DocumentSet.objects.get(id="ld3")
    files = DocumentSetFile.objects.filter(set=ds)
    assert files.filter(replaced_at__isnull=True).get().object_key == "ks/privacy-v2.pdf" and files.count() == 2
    assert DocumentSetLink.objects.get(set=ds, project=p).version == 1
    assert QuestionnaireSet.objects.get(id="lq4").source_name == "saq.xlsx"
    # Requests remember their questionnaire set, and the vendor's submission comes along.
    assert Rfi.objects.get(id="rfi-2").source_set_id == "lq4"
    from apps.rfi.models import Submission
    assert Submission.objects.filter(project=p, user_id="u-client-00000000003", source_set_id="lq4").exists()


def test_second_run_changes_nothing(legacy):
    migrate(legacy["dsn"])
    counts = {m.__name__: m.objects.count() for m in (User, Item, Rfi, Response, Task, FormValue, Risk, Activity, Team, TeamMember)}
    report = migrate(legacy["dsn"])
    assert {m.__name__: m.objects.count() for m in (User, Item, Rfi, Response, Task, FormValue, Risk, Activity, Team, TeamMember)} == counts
    assert report.counts["organizations"]["already here"] == 1


def test_dry_run_rolls_back(legacy):
    from django.core.management import call_command

    call_command("migrate_legacy", source=legacy["dsn"], dry_run=True, stdout=open("/dev/null", "w"))
    assert not Organization.all_objects.filter(id="org-metis-0000000001").exists()


def _s3_or_skip():
    from apps.dataroom import storage

    try:
        storage.client().list_buckets()
    except Exception:  # noqa: BLE001
        pytest.skip("local S3 (SeaweedFS) isn't running")
    return storage.client()


def test_relocation_copies_files_and_reads_questionnaires(legacy, settings):
    import io

    from openpyxl import Workbook

    from apps.legacy.migrator import Report
    from apps.legacy.relocate import relocate

    s3 = _s3_or_skip()
    src, dst = "due-test-legacy-src", "due-test-relocated"
    for b in (src, dst):
        try:
            s3.create_bucket(Bucket=b)
        except s3.exceptions.ClientError:
            pass
        for o in s3.list_objects_v2(Bucket=b).get("Contents", []):
            s3.delete_object(Bucket=b, Key=o["Key"])
    s3.put_object(Bucket=src, Key="org/p/lease.pdf", Body=b"x" * 1234)
    s3.put_object(Bucket=src, Key="ks/privacy-v1.pdf", Body=b"12345")
    s3.put_object(Bucket=src, Key="ks/privacy-v2.pdf", Body=b"123456")
    wb = Workbook()
    ws = wb.active
    ws.append(["No.", "Question", "Guidance", "Category", "Priority"])
    ws.append(["1", "Do you have a modern slavery policy?", "Attach it", "Legal", "High"])
    ws.append(["2", "Who audits your suppliers?", "", "", "urgent"])
    buf = io.BytesIO()
    wb.save(buf)
    s3.put_object(Bucket=src, Key="ks/saq.xlsx", Body=buf.getvalue())

    settings.LEGACY_S3 = {**settings.LEGACY_S3, "bucket": src, "endpoint_url": None, "access_key": None}
    settings.S3 = {**settings.S3, "bucket": dst}
    migrate(legacy["dsn"])
    report = Report()
    relocate(report, workers=4)
    c = report.counts["objects"]
    # lease + old (missing at source) + two set files + the questionnaire
    assert c["copied"] == 4 and c["missing at source"] == 1 and c["total"] == 5, report.as_text()
    assert any("doc-old-000000000002" in a for a in report.attention)
    assert s3.head_object(Bucket=dst, Key="org/p/lease.pdf")["ContentLength"] == 1234
    qs = QuestionnaireSet.objects.get(id="lq4")
    assert [q["question"] for q in qs.questions] == ["Do you have a modern slavery policy?", "Who audits your suppliers?"]
    assert qs.questions[0]["details"] == "Attach it" and qs.questions[1]["priority"] == ""  # unknown priority cleared, flagged
    # A second run copies nothing again.
    again = Report()
    relocate(again, workers=4)
    assert again.counts["objects"]["already here"] == 4 and again.counts["objects"]["copied"] == 0
