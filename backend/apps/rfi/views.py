"""Requests (RFIs) under /api/v1/projects/{key}/rfis, and vendors under /api/v1/vendors."""

from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response as R
from rest_framework.views import APIView

from apps.core.exceptions import DueError, Forbidden
from apps.core.sheets import read_upload, write_xlsx
from apps.dataroom.present import person
from apps.dataroom.views import RoomView, _xlsx
from apps.orgs.permissions import IsOrgInternal
from apps.review.form import REF
from apps.review.models import Question, Template

from . import services
from apps.projects.models import Project

from .access import RfiAccess
from .models import Category, Priority, Response, Rfi, Status, Vendor


def rfi_dict(ra: RfiAccess, rfi: Rfi, room=None, detail=False):
    responses = ra.responses(rfi) if detail else None
    shown = [u for u in rfi.assignees.all() if ra.sees_person(u.id)]
    data = {
        "id": rfi.id,
        "number": rfi.number,
        "question": rfi.question,
        "details": rfi.details,
        "priority": rfi.priority,
        "status": rfi.status,
        "status_label": rfi.get_status_display(),
        "due_date": rfi.due_date,
        "categories": [{"id": c.id, "name": c.name, "parent_id": c.parent_id} for c in rfi.categories.all()],
        "assignees": [person(u) for u in shown],
        "audience_team_ids": [t.id for t in rfi.audience.all()],
        "documents": [
            {"id": d.id, "name": d.name} if (room is None or d.id in room.full) else {"id": None, "name": None}
            for d in rfi.documents.all() if d.deleted_at is None
        ],
        "vendor": {"id": rfi.vendor_id, "name": rfi.vendor.name} if rfi.vendor_id else None,
        "assessment_criteria": rfi.assessment_criteria,
        "created_by": person(rfi.created_by) if ra.sees_person(rfi.created_by_id) else None,
        "created_at": rfi.created_at,
        "updated_at": rfi.updated_at,
        "following": ra.user_id in {f.id for f in rfi.followers.all()},
        "answer_count": getattr(rfi, "answer_count", None),
        "can": {"edit": ra.can_edit(rfi), "manage": ra.manages_all},
    }
    if not ra.external:
        data.update(
            {
                "meets_criteria": rfi.meets_criteria,
                "risk_rating": rfi.risk_rating,
                "weight": rfi.weight,
                "notes": rfi.notes,
                "recommendation": rfi.recommendation,
            }
        )
    accepted = rfi.accepted_answer
    data["accepted_answer"] = (
        {"id": accepted.id, "body": accepted.body, "author": person(accepted.author)}
        if accepted and accepted.deleted_at is None and (not ra.external or ra.sees_person(accepted.author_id))
        else None
    )
    if detail:
        data["responses"] = [
            {
                "id": r.id,
                "body": r.body,
                "is_comment": r.is_comment,
                "private": r.visibility == Response.PRIVATE,
                "author": person(r.author),
                "created_at": r.created_at,
                "edited_at": r.edited_at,
                "accepted": rfi.accepted_answer_id == r.id,
                "documents": [{"id": d.id, "name": d.name} if (room is None or d.id in room.full) else {"id": None, "name": None} for d in r.documents.all()],
                "can": {"edit": (r.author_id == ra.user_id or ra.manages_all) and rfi.accepted_answer_id != r.id},
            }
            for r in responses
        ]
    return data


def prefetched(qs):
    return qs.select_related("created_by", "vendor", "accepted_answer__author").prefetch_related(
        "assignees", "audience", "categories", "documents", "followers"
    )


class RfiView(RoomView):
    write = True

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.ra = RfiAccess(self.access, request.membership)

    def get_rfi(self, number) -> Rfi:
        rfi = prefetched(self.ra.visible()).filter(number=number).first()
        if not rfi:
            raise Http404
        return rfi


class RfisView(RfiView):
    def get(self, request, key):
        p = request.query_params
        qs = self.ra.visible().annotate(answer_count=Count("responses", filter=Q(responses__deleted_at__isnull=True, responses__is_comment=False)))
        if p.get("status"):
            qs = qs.filter(status__in=p["status"].split(","))
        if p.get("priority"):
            pr = p["priority"].split(",")
            qs = qs.filter(Q(priority__in=pr) | (Q(priority="") if "NONE" in pr else Q(pk__in=[])))
        if p.get("assignee"):
            qs = qs.filter(assignees__in=["me" == a and request.user.id or a for a in p["assignee"].split(",")]).distinct()
        if p.get("category"):
            qs = qs.filter(categories__in=p["category"].split(",")).distinct()
        if p.get("vendor"):
            qs = qs.filter(vendor_id=p["vendor"])
        q = (p.get("q") or "").strip()
        if q:
            match = Q(question__icontains=q) | Q(details__icontains=q)
            if q.lstrip("#").isdigit():
                match |= Q(number=int(q.lstrip("#")))
            answered = Response.objects.filter(rfi__project=self.access.project, deleted_at__isnull=True, body__icontains=q)
            if self.ra.external:
                answered = answered.filter(Q(author_id=request.user.id) | Q(visibility=Response.PUBLIC, author_id__in=self.ra.internal | self.ra.teammates))
            qs = qs.filter(match | Q(id__in=answered.values("rfi_id"))).distinct()
        order = {"number": "number", "-number": "-number", "updated": "-updated_at", "priority": "priority"}.get(p.get("order") or "", "number")
        total = qs.count()
        page = max(1, int(p.get("page") or 1))
        size = min(200, max(1, int(p.get("page_size") or 50)))
        rows = list(prefetched(qs.order_by(order))[(page - 1) * size : page * size])
        room = self.room()
        visible = self.ra.visible()
        counts = {s: visible.filter(status=s).count() for s in Status.values}
        return R(
            {
                "results": [rfi_dict(self.ra, r, room) for r in rows],
                "total": total,
                "page": page,
                "page_size": size,
                "counts": counts,
                "can_create": self.ra.can_create and not self.access.project.is_archived,
                "manages_all": self.ra.manages_all,
            }
        )

    def post(self, request, key):
        rfi = services.create(self.ra, request.user, self.room(), request.data)
        return R(rfi_dict(self.ra, prefetched(Rfi.objects.filter(pk=rfi.pk)).get(), self.room(), detail=True), status=201)


class RfiDetailView(RfiView):
    def get(self, request, key, number):
        rfi = self.get_rfi(number)
        return R(rfi_dict(self.ra, rfi, self.room(), detail=True))

    def patch(self, request, key, number):
        rfi = self.get_rfi(number)
        room = self.room()
        services.update(self.ra, request.user, room, rfi, request.data)
        return R(rfi_dict(self.ra, self.get_rfi(number), room, detail=True))

    def delete(self, request, key, number):
        rfi = self.get_rfi(number)
        if not self.ra.manages_all and not (rfi.created_by_id == request.user.id and rfi.status != Status.APPROVED):
            raise Forbidden("You can't delete this request.")
        rfi.deleted_at = timezone.now()
        rfi.save(update_fields=["deleted_at"])
        return R(status=204)


class RfiActionView(RfiView):
    def post(self, request, key, number, action):
        rfi = self.get_rfi(number)
        room = self.room()
        if action == "responses":
            services.respond(
                self.ra, request.user, room, rfi, request.data.get("body", ""), bool(request.data.get("is_comment")),
                bool(request.data.get("private")), request.data.get("document_ids") or [],
            )
        elif action == "approve":
            services.approve(self.ra, rfi, request.data.get("response_id", ""))
        elif action == "reopen":
            services.reopen(self.ra, rfi)
        elif action == "follow":
            rfi.followers.add(request.user)
        elif action == "unfollow":
            rfi.followers.remove(request.user)
        elif action == "remind":
            return R(services.remind(self.ra, request.user, [rfi]))
        else:
            raise Http404
        return R(rfi_dict(self.ra, self.get_rfi(number), room, detail=True))


class ResponseView(RfiView):
    def _get(self, number, response_id):
        rfi = self.get_rfi(number)
        resp = next((r for r in self.ra.responses(rfi) if r.id == response_id), None)
        if not resp:
            raise Http404
        return rfi, resp

    def patch(self, request, key, number, response_id):
        _, resp = self._get(number, response_id)
        services.edit_response(self.ra, request.user, resp, request.data.get("body", ""))
        return R(rfi_dict(self.ra, self.get_rfi(number), self.room(), detail=True))

    def delete(self, request, key, number, response_id):
        _, resp = self._get(number, response_id)
        services.delete_response(self.ra, request.user, resp)
        return R(rfi_dict(self.ra, self.get_rfi(number), self.room(), detail=True))


class BulkView(RfiView):
    def post(self, request, key):
        numbers = request.data.get("numbers") or []
        action = request.data.get("action")
        if not isinstance(numbers, list) or not 1 <= len(numbers) <= 500:
            raise serializers.ValidationError({"numbers": "Pick between 1 and 500 requests."})
        rfis = list(prefetched(self.ra.visible()).filter(number__in=numbers))
        if len(rfis) != len(set(numbers)):
            raise Http404
        if action == "remind":
            return R(services.remind(self.ra, request.user, rfis))
        if not self.ra.manages_all:
            raise Forbidden("Only request managers change several requests at once.")
        room = self.room()
        with transaction.atomic():
            if action == "delete":
                Rfi.objects.filter(pk__in=[r.pk for r in rfis]).update(deleted_at=timezone.now())
            elif action in ("status", "priority", "assignee_ids", "audience_team_ids"):
                field = action if action in ("assignee_ids", "audience_team_ids") else action
                for r in rfis:
                    if action == "status" and r.status == Status.APPROVED:
                        continue
                    services.update(self.ra, request.user, room, r, {field: request.data.get("value")})
            else:
                raise serializers.ValidationError({"action": "Unknown action."})
        return R({"changed": len(rfis)})


class CategoriesView(RfiView):
    def get(self, request, key):
        cats = Category.objects.filter(parent__isnull=True).filter(Q(project__isnull=True) | Q(project=self.access.project)).prefetch_related(
            Prefetch("subcategories", queryset=Category.objects.filter(Q(project__isnull=True) | Q(project=self.access.project)))
        )
        return R([{"id": c.id, "name": c.name, "subcategories": [{"id": s.id, "name": s.name} for s in c.subcategories.all()]} for c in cats])

    def post(self, request, key):
        if self.ra.external:
            raise Forbidden("Clients and vendors can't add categories.")
        from apps.core.ids import new_id

        name = (request.data.get("name") or "").strip()
        if not name or len(name) > 120:
            raise serializers.ValidationError({"name": "Name the category."})
        parent = request.data.get("parent_id")
        if parent and not Category.objects.filter(id=parent, parent__isnull=True).filter(Q(project__isnull=True) | Q(project=self.access.project)).exists():
            raise serializers.ValidationError({"parent_id": "Unknown category."})
        c = Category.objects.create(id=new_id(), name=name, parent_id=parent or None, project=self.access.project, order=999)
        return R({"id": c.id, "name": c.name, "parent_id": c.parent_id}, status=201)


class PeopleView(RfiView):
    def get(self, request, key):
        from apps.projects.models import TeamMember

        seen = {}
        for tm in TeamMember.objects.filter(team__project=self.access.project, team__deleted_at__isnull=True).select_related("user"):
            if self.ra.sees_person(tm.user_id):
                seen[tm.user_id] = person(tm.user)
        teams = [] if self.ra.external else [
            {"id": t.id, "name": t.name, "side": t.side}
            for t in self.access.project.teams.filter(deleted_at__isnull=True, is_managers=False)
        ]
        return R({"people": sorted(seen.values(), key=lambda x: x["name"].lower()), "teams": teams})


EXPORT_FIELDS = [
    ("number", "#"), ("question", "Request"), ("details", "Details"), ("status", "Status"), ("priority", "Priority"),
    ("categories", "Categories"), ("assignees", "Assignees"), ("answer", "Approved answer"), ("assessment_criteria", "Assessment criteria"),
    ("meets_criteria", "Meets criteria"), ("risk_rating", "Risk rating"), ("weight", "Weight"), ("notes", "Notes"),
    ("recommendation", "Recommendation"), ("vendor", "Vendor"), ("created", "Created"),
]


class ExportView(RfiView):
    """Everyone who sees requests can export what they see (legacy answered 403)."""

    def get(self, request, key):
        fields = [f for f in (request.query_params.get("fields") or "").split(",") if f] or [f for f, _ in EXPORT_FIELDS]
        allowed = [f for f, _ in EXPORT_FIELDS if f in fields and not (self.ra.external and f in ("meets_criteria", "risk_rating", "weight", "notes", "recommendation"))]
        labels = dict(EXPORT_FIELDS)
        rows = []
        for r in prefetched(self.ra.visible()).order_by("number"):
            d = rfi_dict(self.ra, r)
            v = {
                "number": r.number, "question": r.question, "details": r.details, "status": r.get_status_display(),
                "priority": r.get_priority_display() if r.priority else "", "categories": ", ".join(c["name"] for c in d["categories"]),
                "assignees": ", ".join(a["name"] for a in d["assignees"]), "answer": (d["accepted_answer"] or {}).get("body", ""),
                "assessment_criteria": r.assessment_criteria, "meets_criteria": r.get_meets_criteria_display() if r.meets_criteria else "",
                "risk_rating": r.get_risk_rating_display() if r.risk_rating else "", "weight": float(r.weight) if r.weight is not None else "",
                "notes": r.notes, "recommendation": r.recommendation, "vendor": r.vendor.name if r.vendor_id else "",
                "created": r.created_at.strftime("%Y-%m-%d"),
            }
            rows.append([v[f] for f in allowed])
        data = write_xlsx("Requests", [labels[f] for f in allowed], rows)
        return _xlsx(data, f"{self.access.project.slug}-requests.xlsx")


PRIORITY_WORDS = {"high": "HIGH", "h": "HIGH", "medium": "MEDIUM", "med": "MEDIUM", "m": "MEDIUM", "low": "LOW", "l": "LOW", "": ""}


class ImportParseView(RfiView):
    parser_classes = [MultiPartParser]

    def post(self, request, key):
        if not self.ra.can_create:
            raise Forbidden("You can't raise requests in this project.")
        f = request.FILES.get("file")
        if not f:
            raise serializers.ValidationError({"file": "Choose a file."})
        return R(read_upload(f))


class ImportView(RfiView):
    """Rows the client mapped: [{question, details?, assessment_criteria?, priority?, category?}].
    Blank requests are skipped and reported; unknown priorities and categories
    are refused before anything is created."""

    parser_classes = [JSONParser]

    def post(self, request, key):
        rows = request.data.get("rows")
        if not isinstance(rows, list) or not rows:
            raise serializers.ValidationError({"rows": "Nothing to import."})
        cats = {c.name.strip().lower(): c.id for c in Category.objects.filter(Q(project__isnull=True) | Q(project=self.access.project))}
        problems, clean, skipped = [], [], 0
        for i, row in enumerate(rows, start=2):
            q = (str(row.get("question") or "")).strip()
            if not q:
                skipped += 1
                continue
            pr = PRIORITY_WORDS.get(str(row.get("priority") or "").strip().lower())
            if pr is None:
                problems.append(f"Row {i}: priority “{row.get('priority')}” isn't High, Medium or Low.")
            cat_names = [c.strip() for c in str(row.get("category") or "").split(";") if c.strip()]
            cat_ids = []
            for cn in cat_names:
                cid = cats.get(cn.lower())
                if not cid:
                    problems.append(f"Row {i}: category “{cn}” doesn't exist.")
                else:
                    cat_ids.append(cid)
            clean.append({"question": q, "details": row.get("details") or "", "assessment_criteria": row.get("assessment_criteria") or "", "priority": pr or "", "category_ids": cat_ids})
        if problems:
            raise DueError(problems[0] + (f" ({len(problems) - 1} more)" if len(problems) > 1 else ""), code="invalid_import", status_code=422)
        if not clean:
            raise DueError("Every row was empty.", code="invalid_import", status_code=422)
        room = self.room()
        with transaction.atomic():
            for c in clean:
                services.create(self.ra, request.user, room, c)
        return R({"created": len(clean), "skipped": skipped}, status=201)


class FromTemplateView(RfiView):
    """Creates one request per question of a questionnaire or RFI list template,
    optionally sent to a vendor."""

    def get(self, request, key):
        ts = Template.visible_to(self.access.project.organization_id).filter(kind__in=["QUESTIONNAIRE", "RFI_LIST"]).order_by("name")
        return R([{"id": t.id, "name": t.name, "kind": t.kind, "questions": len(_template_questions(t))} for t in ts])

    def post(self, request, key):
        t = Template.visible_to(self.access.project.organization_id).filter(id=request.data.get("template_id")).first()
        if not t:
            raise serializers.ValidationError({"template_id": "Choose a template."})
        vendor = None
        if request.data.get("vendor_id"):
            vendor = Vendor.objects.filter(id=request.data["vendor_id"], organization_id=self.access.project.organization_id, deleted_at__isnull=True).first()
            if not vendor:
                raise serializers.ValidationError({"vendor_id": "Choose a vendor of your organization."})
        texts = _template_questions(t)
        if not texts:
            raise DueError("This template has no questions to send.", code="empty_template", status_code=422)
        room = self.room()
        with transaction.atomic():
            for text, desc in texts:
                services.create(
                    self.ra, request.user, room,
                    {"question": text, "details": desc, "assignee_ids": request.data.get("assignee_ids") or [], "audience_team_ids": request.data.get("audience_team_ids") or []},
                    vendor=vendor, template=t,
                )
        return R({"created": len(texts)}, status=201)


def _template_questions(t: Template) -> list[tuple[str, str]]:
    ids, seen = [], set()
    stack = [e for p in t.pages or [] for e in p.get("elements") or []]
    stack.reverse()
    while stack:
        e = stack.pop()
        for html in [e.get("htmlContent") or ""] + [c.get("htmlContent") or "" for c in e.get("tableCells") or []]:
            for qid in REF.findall(html):
                if qid not in seen:
                    seen.add(qid)
                    ids.append(qid)
        stack.extend(reversed(e.get("children") or []))
    qs = {q.id: q for q in Question.objects.filter(id__in=ids).exclude(type="COLLECTION")}
    return [(qs[i].text, qs[i].description) for i in ids if i in qs]


class AnalysisView(RfiView):
    def get(self, request, key):
        if self.ra.external:
            raise Forbidden("The analysis is for your own team.")
        qs = prefetched(self.ra.visible()).order_by("number")
        if request.query_params.get("vendor"):
            qs = qs.filter(vendor_id=request.query_params["vendor"])
        return R([rfi_dict(self.ra, r) for r in qs])


SCORE = {"YES": Decimal(1), "PARTIALLY": Decimal("0.5"), "NO": Decimal(0)}


class DashboardView(RfiView):
    """Per-vendor response rates and scores (the legacy RFI dashboard)."""

    def get(self, request, key):
        if self.ra.external:
            raise Forbidden("The dashboard is for your own team.")
        qs = self.ra.visible().select_related("vendor")
        rows = {}
        for r in qs:
            v = rows.setdefault(r.vendor_id, {"vendor": {"id": r.vendor_id, "name": r.vendor.name if r.vendor_id else "Not sent to a vendor"}, "total": 0, "approved": 0, "answered": 0, "w": Decimal(0), "s": Decimal(0), "first": r.created_at, "due": r.due_date, "risk": r.vendor.risk_level if r.vendor_id else ""})
            v["total"] += 1
            v["approved"] += r.status == Status.APPROVED
            v["answered"] += r.status in (Status.COMPLETED, Status.APPROVED, Status.IN_PROGRESS)
            if r.meets_criteria:
                w = r.weight if r.weight is not None else Decimal(1)
                v["w"] += w
                v["s"] += w * SCORE[r.meets_criteria]
            v["first"] = min(v["first"], r.created_at)
        out = []
        for v in rows.values():
            rate = v["approved"] / v["total"] if v["total"] else 0
            score = float(v["s"] / v["w"]) if v["w"] else None
            status = "COMPLETED" if v["approved"] == v["total"] else ("IN_PROGRESS" if v["answered"] else "NOT_STARTED")
            out.append({"vendor": v["vendor"], "total": v["total"], "approved": v["approved"], "response_rate": rate, "score": score, "sent_at": v["first"], "due_date": v["due"], "status": status, "risk_level": v["risk"]})
        out.sort(key=lambda x: (x["vendor"]["id"] is None, x["vendor"]["name"].lower()))
        total = sum(x["total"] for x in out)
        approved = sum(x["approved"] for x in out)
        vendors = [x for x in out if x["vendor"]["id"]]
        return R(
            {
                "overall_response_rate": approved / total if total else 0,
                "vendors": out,
                "summary": {
                    "suppliers": len(vendors),
                    "completed": sum(1 for x in vendors if x["status"] == "COMPLETED"),
                    "in_progress": sum(1 for x in vendors if x["status"] == "IN_PROGRESS"),
                    "not_started": sum(1 for x in vendors if x["status"] == "NOT_STARTED"),
                    "low": sum(1 for x in vendors if x["risk_level"] == "LOW"),
                    "medium": sum(1 for x in vendors if x["risk_level"] == "MEDIUM"),
                    "high": sum(1 for x in vendors if x["risk_level"] == "HIGH"),
                },
            }
        )


# -- vendors (organization) -------------------------------------------------------


class VendorSerializer(serializers.ModelSerializer):
    rfi_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Vendor
        fields = ["id", "name", "abn", "address", "contact_person", "email", "goods_and_services", "category", "risk_level", "rfi_count", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_name(self, v):
        v = (v or "").strip()
        if not v:
            raise serializers.ValidationError("Enter the company name.")
        return v

    def validate_risk_level(self, v):
        if v not in ("", *Priority.values):
            raise serializers.ValidationError("Low, Medium or High.")
        return v


class VendorsView(APIView):
    permission_classes = [IsOrgInternal]

    def qs(self, request):
        return Vendor.objects.filter(organization=request.organization, deleted_at__isnull=True, is_supplier=False).annotate(rfi_count=Count("rfis", filter=Q(rfis__deleted_at__isnull=True)))

    def get(self, request):
        q = (request.query_params.get("q") or "").strip()
        qs = self.qs(request)
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(email__icontains=q) | Q(category__icontains=q))
        return R(VendorSerializer(qs, many=True).data)

    def post(self, request):
        rows = request.data.get("vendors")
        if isinstance(rows, list):
            out = []
            with transaction.atomic():
                for i, row in enumerate(rows, start=2):
                    ser = VendorSerializer(data=row)
                    if not ser.is_valid():
                        field, msg = next(iter(ser.errors.items()))
                        raise DueError(f"Row {i}: {field}: {msg[0]}", code="invalid_import", status_code=422)
                    out.append(ser.save(organization=request.organization, created_by=request.user))
            return R({"created": len(out)}, status=201)
        ser = VendorSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.save(organization=request.organization, created_by=request.user)
        return R(VendorSerializer(v).data, status=201)


class VendorView(APIView):
    permission_classes = [IsOrgInternal]

    def _get(self, request, pk):
        return get_object_or_404(Vendor, pk=pk, organization=request.organization, deleted_at__isnull=True)

    def get(self, request, pk):
        """The supplier page: its details, the projects it's part of and the
        questionnaires (requests) still outstanding, within what the caller sees."""
        from apps.projects.access import access_for

        v = self._get(request, pk)
        projects = []
        for project in Project.objects.filter(organization=request.organization, rfis__vendor=v, rfis__deleted_at__isnull=True).distinct().order_by("name"):
            acc = access_for(request.membership, project)
            if not acc:
                continue
            rows = list(RfiAccess(acc, request.membership).visible().filter(vendor=v).order_by("number"))
            if not rows:
                continue
            open_rows = [r for r in rows if r.status != Status.APPROVED]
            projects.append({
                "project": {"id": project.id, "name": project.name, "slug": project.slug},
                "total": len(rows), "approved": len(rows) - len(open_rows),
                "outstanding": [{"number": r.number, "question": r.question[:200], "status": r.status, "due_date": r.due_date} for r in open_rows[:50]],
                "due_date": min((r.due_date for r in open_rows if r.due_date), default=None),
            })
        data = VendorSerializer(v).data
        data["rfi_count"] = sum(p["total"] for p in projects)
        data["projects"] = projects
        data["outstanding"] = sum(len(p["outstanding"]) for p in projects)
        return R(data)

    def patch(self, request, pk):
        ser = VendorSerializer(self._get(request, pk), data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return R(ser.data)

    def delete(self, request, pk):
        v = self._get(request, pk)
        v.deleted_at = timezone.now()
        v.save(update_fields=["deleted_at"])
        return R(status=204)


class VendorExportView(APIView):
    permission_classes = [IsOrgInternal]

    def get(self, request):
        rows = [[v.name, v.abn, v.address, v.contact_person, v.email, v.goods_and_services, v.category, v.risk_level.title()] for v in Vendor.objects.filter(organization=request.organization, deleted_at__isnull=True, is_supplier=False)]
        return _xlsx(write_xlsx("Vendors", ["Company name", "Business number", "Registered address", "Contact person", "Email", "Goods and services", "Category", "Risk level"], rows), "vendors.xlsx")


class VendorParseView(APIView):
    permission_classes = [IsOrgInternal]
    parser_classes = [MultiPartParser]

    def post(self, request):
        f = request.FILES.get("file")
        if not f:
            raise serializers.ValidationError({"file": "Choose a file."})
        return R(read_upload(f))


