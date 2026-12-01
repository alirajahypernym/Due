"""RFI writes and notifications."""

import re
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.core.exceptions import DueError, Forbidden
from apps.notifications.services import notify
from apps.core.text import clean_text
from apps.dataroom.models import Item
from apps.orgs.models import Membership
from apps.projects.models import Team, TeamMember

from .access import RfiAccess
from .models import Category, Counter, Priority, ReminderSend, Response, Rfi, Status

MENTION = re.compile(r"@\[([^\]]{1,120})\]\(([A-Za-z0-9_-]{10,40})\)")
REMINDER_CAP = timedelta(hours=24)


def _bad(msg, code="validation_error", status=422):
    return DueError(msg, code=code, status_code=status)


def next_number(project) -> int:
    counter, _ = Counter.objects.select_for_update().get_or_create(project=project)
    if counter.last == 0:
        counter.last = max(Rfi.objects.filter(project=project).values_list("number", flat=True), default=0)
    counter.last += 1
    counter.save(update_fields=["last"])
    return counter.last


def clean_question(q) -> str:
    q = clean_text(q if isinstance(q, str) else "")
    if not q:
        raise _bad("Write the request.", "question_required")
    if len(q) > 5000:
        raise _bad("Keep the request under 5,000 characters.")
    return q


def project_people(project) -> set[str]:
    return set(TeamMember.objects.filter(team__project=project, team__deleted_at__isnull=True).values_list("user_id", flat=True))


def check_assignees(ra: RfiAccess, ids) -> list[str]:
    ids = list(dict.fromkeys(ids or []))
    on_project = project_people(ra.project)
    for uid in ids:
        if uid not in on_project or not ra.sees_person(uid):
            raise _bad("Assignees must be people on the project's teams.", "invalid_assignee")
    return ids


def check_audience(ra: RfiAccess, ids) -> list[str]:
    ids = list(dict.fromkeys(ids or []))
    valid = set(Team.objects.filter(project=ra.project, deleted_at__isnull=True, is_managers=False).values_list("id", flat=True))
    for t in ids:
        if t not in valid or (ra.external and t not in ra.team_ids):
            raise _bad("Choose teams of this project.", "invalid_audience")
    return ids


def check_categories(project, ids) -> list[str]:
    ids = list(dict.fromkeys(ids or []))
    valid = set(Category.objects.filter(id__in=ids).filter(project__isnull=True).values_list("id", flat=True)) | set(
        Category.objects.filter(id__in=ids, project=project).values_list("id", flat=True)
    )
    if set(ids) - valid:
        raise _bad("Unknown category.", "invalid_category")
    return ids


def check_documents(room, ids) -> list[str]:
    ids = list(dict.fromkeys(ids or []))
    if len(ids) > 50 or any(i not in room.full or room.items[i].kind != Item.FILE for i in ids):
        raise _bad("Link files you can see in this project's data room.", "invalid_document")
    return ids


def create(ra: RfiAccess, user, room, data: dict, vendor=None, template=None, source_set=None) -> Rfi:
    if not ra.can_create:
        raise Forbidden("You can't raise requests in this project.")
    q = clean_question(data.get("question"))
    priority = data.get("priority") or ""
    if priority not in ("", *Priority.values):
        raise _bad("Unknown priority.")
    with transaction.atomic():
        assignees = check_assignees(ra, data.get("assignee_ids"))
        audience = check_audience(ra, data.get("audience_team_ids"))
        cats = check_categories(ra.project, data.get("category_ids"))
        docs = check_documents(room, data.get("document_ids")) if room else []
        rfi = Rfi.objects.create(
            project=ra.project,
            number=next_number(ra.project),
            question=q,
            details=(data.get("details") or "").strip(),
            priority=priority,
            due_date=data.get("due_date") or None,
            assessment_criteria=(data.get("assessment_criteria") or "").strip(),
            created_by=user,
            vendor=vendor,
            source_template=template,
            source_set=source_set,
        )
        rfi.assignees.set(assignees)
        rfi.audience.set(audience)
        rfi.categories.set(cats)
        rfi.documents.set(docs)
        rfi.followers.add(user)
    transaction.on_commit(lambda: notify_assigned(rfi, user, assignees))
    return rfi


FIELDS_CREATOR = {"question", "details", "priority", "due_date", "category_ids", "document_ids", "assessment_criteria"}
FIELDS_MANAGER = FIELDS_CREATOR | {"status", "assignee_ids", "audience_team_ids", "meets_criteria", "risk_rating", "weight", "notes", "recommendation"}


def update(ra: RfiAccess, user, room, rfi: Rfi, data: dict) -> Rfi:
    allowed = FIELDS_MANAGER if ra.manages_all else (FIELDS_CREATOR if ra.can_edit(rfi) else set())
    unknown = set(data) - FIELDS_MANAGER
    if unknown:
        raise _bad(f"Unknown field: {sorted(unknown)[0]}")
    if set(data) - allowed:
        raise Forbidden("You can't change that on this request.")
    new_assignees: list[str] = []
    with transaction.atomic():
        rfi = Rfi.objects.select_for_update().get(pk=rfi.pk)
        if "question" in data:
            rfi.question = clean_question(data["question"])
        if "details" in data:
            rfi.details = (data["details"] or "").strip()
        if "priority" in data:
            # Priority is independent of status (legacy reset an approval here).
            if (data["priority"] or "") not in ("", *Priority.values):
                raise _bad("Unknown priority.")
            rfi.priority = data["priority"] or ""
        if "due_date" in data:
            rfi.due_date = data["due_date"] or None
        if "assessment_criteria" in data:
            rfi.assessment_criteria = (data["assessment_criteria"] or "").strip()
        for f in ("notes", "recommendation"):
            if f in data:
                setattr(rfi, f, (data[f] or "").strip())
        if "meets_criteria" in data:
            if (data["meets_criteria"] or "") not in ("", "YES", "PARTIALLY", "NO"):
                raise _bad("Unknown value.")
            rfi.meets_criteria = data["meets_criteria"] or ""
        if "risk_rating" in data:
            if (data["risk_rating"] or "") not in ("", *Priority.values):
                raise _bad("Unknown rating.")
            rfi.risk_rating = data["risk_rating"] or ""
        if "weight" in data:
            w = data["weight"]
            try:
                rfi.weight = None if w in (None, "") else round(float(w), 2)
            except (TypeError, ValueError):
                raise _bad("Weight must be a number.") from None
            if rfi.weight is not None and not 0 <= rfi.weight <= 1000:
                raise _bad("Weight must be between 0 and 1000.")
        if "status" in data:
            s = data["status"]
            if s not in (Status.NOT_STARTED, Status.IN_PROGRESS, Status.COMPLETED):
                raise _bad("Approve with an answer, or reopen, to change an approval.", "invalid_status")
            if rfi.status == Status.APPROVED:
                raise _bad("Reopen the request before changing its status.", "rfi_approved", 409)
            rfi.status = s
        rfi.save()
        if "assignee_ids" in data:
            ids = check_assignees(ra, data["assignee_ids"])
            before = set(rfi.assignees.values_list("id", flat=True))
            rfi.assignees.set(ids)
            new_assignees = [i for i in ids if i not in before]
        if "audience_team_ids" in data:
            rfi.audience.set(check_audience(ra, data["audience_team_ids"]))
        if "category_ids" in data:
            rfi.categories.set(check_categories(ra.project, data["category_ids"]))
        if "document_ids" in data:
            rfi.documents.set(check_documents(room, data["document_ids"]))
    if new_assignees:
        transaction.on_commit(lambda: notify_assigned(rfi, user, new_assignees))
    return rfi


def respond(ra: RfiAccess, user, room, rfi: Rfi, body: str, is_comment: bool, private: bool, document_ids) -> Response:
    body = (body or "").strip()
    if not body:
        raise _bad("Write something first.", "body_required")
    if private and ra.external:
        raise Forbidden("Internal notes are for your own team.")
    with transaction.atomic():
        rfi = Rfi.objects.select_for_update().get(pk=rfi.pk)
        resp = Response.objects.create(
            rfi=rfi, author=user, body=body[:20000], is_comment=is_comment, visibility=Response.PRIVATE if private else Response.PUBLIC
        )
        resp.documents.set(check_documents(room, document_ids) if room else [])
        mentioned = mentions_in(ra, body)
        resp.mentions.set(mentioned)
        if not is_comment and rfi.status == Status.NOT_STARTED:
            rfi.status = Status.IN_PROGRESS
            rfi.save(update_fields=["status", "updated_at"])
        else:
            rfi.save(update_fields=["updated_at"])
        rfi.followers.add(user)
    transaction.on_commit(lambda: notify_response(rfi, resp, user, mentioned))
    return resp


def mentions_in(ra: RfiAccess, body: str) -> list[str]:
    on_project = project_people(ra.project)
    return [uid for _, uid in MENTION.findall(body) if uid in on_project and ra.sees_person(uid)]


def edit_response(ra: RfiAccess, user, resp: Response, body: str) -> Response:
    body = (body or "").strip()
    if not body:
        raise _bad("Write something first.", "body_required")
    with transaction.atomic():
        rfi = Rfi.objects.select_for_update().get(pk=resp.rfi_id)
        if resp.author_id != user.id and not ra.manages_all:
            raise Forbidden("Only the author can edit this.")
        if rfi.accepted_answer_id == resp.id:
            raise _bad("This is the approved answer. Reopen the request to change it.", "accepted_answer_locked", 409)
        resp.body = body[:20000]
        resp.edited_at = timezone.now()
        resp.save(update_fields=["body", "edited_at"])
    return resp


def delete_response(ra: RfiAccess, user, resp: Response):
    with transaction.atomic():
        rfi = Rfi.objects.select_for_update().get(pk=resp.rfi_id)
        if resp.author_id != user.id and not ra.manages_all:
            raise Forbidden("Only the author can delete this.")
        if rfi.accepted_answer_id == resp.id:
            raise _bad("This is the approved answer. Reopen the request first.", "accepted_answer_locked", 409)
        resp.deleted_at = timezone.now()
        resp.save(update_fields=["deleted_at"])


def approve(ra: RfiAccess, rfi: Rfi, response_id: str) -> Rfi:
    if not ra.manages_all:
        raise Forbidden("Only request managers approve answers.")
    with transaction.atomic():
        rfi = Rfi.objects.select_for_update().get(pk=rfi.pk)
        resp = rfi.responses.filter(pk=response_id, deleted_at__isnull=True).first()
        if not resp:
            raise _bad("Pick an answer to approve.", "answer_required")
        if resp.is_comment or resp.visibility == Response.PRIVATE:
            raise _bad("Comments and internal notes can't be approved.", "not_an_answer")
        if rfi.status == Status.APPROVED:
            raise _bad("Already approved.", "already_approved", 409)
        rfi.accepted_answer = resp
        rfi.status = Status.APPROVED
        rfi.approved_at = timezone.now()
        rfi.save(update_fields=["accepted_answer", "status", "approved_at", "updated_at"])
    return rfi


def reopen(ra: RfiAccess, rfi: Rfi) -> Rfi:
    if not ra.manages_all:
        raise Forbidden("Only request managers reopen requests.")
    with transaction.atomic():
        rfi = Rfi.objects.select_for_update().get(pk=rfi.pk)
        if rfi.status != Status.APPROVED:
            raise _bad("Only approved requests reopen.", "not_approved", 409)
        rfi.status, rfi.accepted_answer, rfi.approved_at = Status.IN_PROGRESS, None, None
        rfi.save(update_fields=["status", "accepted_answer", "approved_at", "updated_at"])
    return rfi


def remind(ra: RfiAccess, user, rfis: list[Rfi]) -> dict:
    if not ra.manages_all:
        raise Forbidden("Only request managers send reminders.")
    open_rfis = [r for r in rfis if r.status in (Status.NOT_STARTED, Status.IN_PROGRESS)]
    per_person: dict[str, list[Rfi]] = {}
    for r in open_rfis:
        for uid in r.assignees.values_list("id", flat=True):
            per_person.setdefault(uid, []).append(r)
    since = timezone.now() - REMINDER_CAP
    with transaction.atomic():
        recent = set(ReminderSend.objects.select_for_update().filter(project=ra.project, sent_at__gte=since).values_list("user_id", flat=True))
        send_to = {u: rs for u, rs in per_person.items() if u not in recent}
        skipped = [u for u in per_person if u in recent]
        if per_person and not send_to:
            raise DueError("Everyone here was reminded in the last 24 hours.", code="reminder_throttled", status_code=429)
        ReminderSend.objects.bulk_create([ReminderSend(project=ra.project, user_id=u, sent_by=user) for u in send_to])
    for uid, rs in send_to.items():
        transaction.on_commit(lambda uid=uid, rs=rs: notify_reminder(uid, rs, user))
    return {"reminded": len(send_to), "skipped": len(skipped), "without_assignees": len([r for r in open_rfis if not r.assignees.exists()])}


# -- notifications ------------------------------------------------------------------


def path(rfi: Rfi) -> str:
    return f"/projects/{rfi.project.slug}/requests?open={rfi.number}"


def link(rfi: Rfi) -> str:
    return f"{settings.FRONTEND_URL}{path(rfi)}"


def notify_assigned(rfi: Rfi, actor: User, user_ids):
    notify(
        user_ids, actor=actor, project=rfi.project, kind="rfi.assigned",
        title=f"Request #{rfi.number} is assigned to you",
        body=f"{actor.name} asked: “{rfi.question[:400]}”",
        url=path(rfi), email_subject=f"Request #{rfi.number} on {rfi.project.name} is assigned to you",
        action_label="Open the request",
    )


def notify_response(rfi: Rfi, resp: Response, actor: User, mentioned):
    text = MENTION.sub(r"@\1", resp.body)[:600]
    notify(
        mentioned, actor=actor, project=rfi.project, kind="rfi.mention", mention=True,
        title=f"{actor.name} mentioned you on request #{rfi.number}", body=text, url=path(rfi),
        email_heading="You were mentioned", action_label="Open the request",
    )
    kind = "comment" if resp.is_comment else "answer"
    recipients = set(rfi.followers.values_list("id", flat=True)) | set(rfi.assignees.values_list("id", flat=True)) | {rfi.created_by_id}
    recipients -= set(mentioned)
    if resp.visibility == Response.PRIVATE:
        externals = set(Membership.objects.filter(organization=rfi.project.organization, role__in=["CLIENT", "VENDOR"]).values_list("user_id", flat=True))
        recipients -= externals
    notify(
        recipients, actor=actor, project=rfi.project, kind=f"rfi.{kind}",
        title=f"{actor.name} {'added an answer to' if kind == 'answer' else 'commented on'} request #{rfi.number}",
        body=text, url=path(rfi), email_subject=f"New {kind} on request #{rfi.number}", action_label="Open the request",
    )


def notify_reminder(user_id, rfis, actor):
    lines = "; ".join(f"#{r.number} {r.question[:80]}" for r in rfis[:5])
    more = f" and {len(rfis) - 5} more" if len(rfis) > 5 else ""
    project = rfis[0].project
    notify(
        [user_id], actor=actor, project=project, kind="rfi.reminder",
        title=f"{len(rfis)} request{'s' if len(rfis) != 1 else ''} on {project.name} need your answer",
        body=f"{actor.name} is waiting on: {lines}{more}.", url=f"/projects/{project.slug}/requests?assignee=me",
        email_heading="A reminder from your deal team", action_label="Answer the requests",
    )
