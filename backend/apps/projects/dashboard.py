"""The home dashboard: progress across every project the caller can see.

Everything is counted with the caller's own access (the data room's Room,
the RFI visibility rules, the register's team-only rule), so the dashboard
never reveals a number its drill-down page wouldn't show."""

from datetime import date, datetime, time, timedelta

from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.dataroom.models import Activity, Assignment, Item
from apps.dataroom.room import Room
from apps.orgs.permissions import HasOrganization
from apps.review.models import Risk, RiskCategory
from apps.review.services import can_use_register
from apps.rfi.access import RfiAccess
from apps.rfi.models import Status

from .access import access_for, visible_projects

RANGES = {"4w": 4, "12w": 12, "26w": 26}


def week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


class DashboardView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        weeks = RANGES.get(request.query_params.get("range") or "12w", 12)
        today = timezone.localdate()
        first_week = week_start(today) - timedelta(weeks=weeks - 1)
        start = timezone.make_aware(datetime.combine(first_week, time.min))
        prev_start = start - timedelta(weeks=weeks)
        buckets = [first_week + timedelta(weeks=i) for i in range(weeks)]

        wanted = {p for p in (request.query_params.get("projects") or "").split(",") if p}
        projects = list(visible_projects(request.membership).filter(archived_at__isnull=True).order_by("name"))
        all_projects = [{"id": p.id, "slug": p.slug, "name": p.name} for p in projects]
        if wanted:
            projects = [p for p in projects if p.id in wanted]

        def series():
            return [0] * weeks

        spark = {k: series() for k in ("raised", "approved", "uploads", "reviewed", "risks")}
        prev = {k: 0 for k in spark}

        def bump(key, when):
            if when is None:
                return
            if when >= start:
                i = (week_start(timezone.localdate(when)) - first_week).days // 7
                if 0 <= i < weeks:
                    spark[key][i] += 1
            elif when >= prev_start:
                prev[key] += 1

        rows, needs_requests, needs_reviews, needs_risks, deadlines, feed = [], [], [], [], [], []
        risk_levels = {"LOW": 0, "MEDIUM": 0, "HIGH": 0}
        risk_categories: dict[str, int] = {}
        totals = {"documents": 0, "reviewed": 0, "in_review": 0, "requests_open": 0, "requests_overdue": 0, "requests_total": 0, "risks_open": 0, "risks_high": 0}

        for p in projects:
            access = access_for(request.membership, p)
            if access is None:
                continue
            room = Room(access, request.membership)
            files = room.hydrate([i for i in room.items.values() if i.kind == Item.FILE and i.id in room.full and not i.is_placeholder])
            review = {"TO_REVIEW": 0, "IN_PROGRESS": 0, "REVIEWED": 0}
            for f in files:
                review[f.review_status] = review.get(f.review_status, 0) + 1
                bump("uploads", f.uploaded_at)
                if f.review_status == "REVIEWED":
                    bump("reviewed", f.reviewed_at)
            placeholders = sum(1 for i in room.items.values() if i.is_placeholder and i.id in room.full)

            ra = RfiAccess(access, request.membership)
            rfis = list(ra.visible().prefetch_related("assignees"))
            req = {s: 0 for s in Status.values}
            overdue = 0
            for r in rfis:
                req[r.status] += 1
                bump("raised", r.created_at)
                bump("approved", r.approved_at)
                open_ = r.status != Status.APPROVED
                if open_ and r.due_date and r.due_date < today:
                    overdue += 1
                if open_ and request.user.id in [a.id for a in r.assignees.all()]:
                    needs_requests.append({
                        "project": {"slug": p.slug, "name": p.name}, "number": r.number, "question": r.question,
                        "status": r.status, "priority": r.priority, "due_date": r.due_date,
                        "overdue": bool(r.due_date and r.due_date < today),
                    })
                if open_ and r.due_date and r.due_date <= today + timedelta(days=30):
                    deadlines.append({"kind": "request", "date": r.due_date, "label": f"#{r.number} {r.question[:90]}", "project": {"slug": p.slug, "name": p.name}, "href": f"/projects/{p.slug}/requests?open={r.number}"})
                if r.approved_at and r.approved_at >= start:
                    feed.append({"kind": "approved", "at": r.approved_at, "text": f"Request #{r.number} approved", "detail": r.question[:120], "project": {"slug": p.slug, "name": p.name}, "href": f"/projects/{p.slug}/requests?open={r.number}"})

            if p.review_date and p.review_date <= today + timedelta(days=30) and access.is_manager:
                deadlines.append({"kind": "project", "date": p.review_date, "label": f"Review {p.name}", "project": {"slug": p.slug, "name": p.name}, "href": f"/projects/{p.slug}/settings"})

            risks_open = risks_high = 0
            if can_use_register(access, request.membership):
                for k in Risk.objects.filter(project=p, deleted_at__isnull=True).prefetch_related("owners"):
                    bump("risks", k.created_at)
                    if k.status == "CLOSED":
                        continue
                    risks_open += 1
                    risks_high += k.risk_level == "HIGH"
                    risk_levels[k.risk_level] += 1
                    key = k.category or "UNSET"
                    risk_categories[key] = risk_categories.get(key, 0) + 1
                    if request.user.id in [o.id for o in k.owners.all()]:
                        needs_risks.append({"project": {"slug": p.slug, "name": p.name}, "id": k.id, "reference": k.reference, "event": k.event or k.description[:90], "level": k.risk_level})
                    if k.review_date and k.review_date <= today + timedelta(days=30):
                        deadlines.append({"kind": "risk", "date": k.review_date, "label": f"Review risk #{k.reference}: {(k.event or k.description)[:80]}", "project": {"slug": p.slug, "name": p.name}, "href": f"/projects/{p.slug}/risks"})

            assigned = set(Assignment.objects.filter(item__project=p, user=request.user).values_list("item_id", flat=True))
            for f in files:
                if f.id in assigned and f.review_status != "REVIEWED":
                    needs_reviews.append({"project": {"slug": p.slug, "name": p.name}, "id": f.id, "name": f.name, "document_type": f.document_type.display_name if f.document_type_id else None, "status": f.review_status})

            for a in Activity.objects.filter(project=p, action__in=["uploaded"], created_at__gte=start).order_by("-created_at")[:6]:
                if a.item_id in room.full:
                    feed.append({"kind": "uploaded", "at": a.created_at, "text": f"{a.actor_name} uploaded {a.item_name}", "detail": a.folder_path or "Top level", "project": {"slug": p.slug, "name": p.name}, "href": f"/projects/{p.slug}/data-room"})

            if p.target_date and p.target_date <= today + timedelta(days=45):
                deadlines.append({"kind": "project", "date": p.target_date, "label": f"{p.name} target date", "project": {"slug": p.slug, "name": p.name}, "href": f"/projects/{p.slug}"})

            n_req = len(rfis)
            done = review["REVIEWED"] + req[Status.APPROVED]
            total_work = len(files) + n_req
            rows.append({
                "id": p.id, "slug": p.slug, "name": p.name, "kind": p.kind, "transaction_type": p.get_transaction_type_display(),
                "target_date": p.target_date, "days_left": (p.target_date - today).days if p.target_date else None,
                "documents": len(files), "placeholders": placeholders, "review": review,
                "requests": req, "requests_total": n_req, "requests_overdue": overdue,
                "risks_open": risks_open, "risks_high": risks_high,
                "progress": (done / total_work) if total_work else None,
            })
            totals["documents"] += len(files)
            totals["reviewed"] += review["REVIEWED"]
            totals["in_review"] += review["IN_PROGRESS"]
            totals["requests_total"] += n_req
            totals["requests_open"] += n_req - req[Status.APPROVED]
            totals["requests_overdue"] += overdue
            totals["risks_open"] += risks_open
            totals["risks_high"] += risks_high

        req_status = {s: sum(r["requests"][s] for r in rows) for s in Status.values}
        cat_labels = dict(RiskCategory.choices)
        deadlines.sort(key=lambda d: d["date"])
        feed.sort(key=lambda f: f["at"], reverse=True)
        needs_requests.sort(key=lambda r: (not r["overdue"], r["due_date"] or date.max, {"HIGH": 0, "MEDIUM": 1, "LOW": 2, "": 3}[r["priority"]]))

        return Response({
            "range": {"key": f"{weeks}w", "weeks": weeks, "from": first_week, "to": today, "labels": buckets},
            "all_projects": all_projects,
            "projects": rows,
            "totals": {**totals, "projects": len(rows)},
            "trend": {**spark, "previous": prev},
            "requests_by_status": req_status,
            "risks": {
                "by_level": risk_levels,
                "by_category": sorted(
                    [{"key": k, "label": cat_labels.get(k, "Not categorised"), "count": v} for k, v in risk_categories.items()],
                    key=lambda x: -x["count"],
                ),
            },
            "needs_you": {"requests": needs_requests[:8], "reviews": needs_reviews[:8], "risks": needs_risks[:8]},
            "deadlines": [d for d in deadlines if d["date"] >= today - timedelta(days=30)][:12],
            "feed": feed[:12],
        })
