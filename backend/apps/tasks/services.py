"""Task writes and the notifications they send."""

import datetime

from django.db import transaction
from django.db.models import Max
from django.utils import timezone

from apps.core.exceptions import DueError, Forbidden
from apps.core.text import clean_text
from apps.dataroom.room import Room
from apps.notifications.services import notify
from apps.review.models import Risk
from apps.review.services import can_use_register
from apps.rfi.access import RfiAccess
from apps.rfi.services import MENTION

from .access import TaskAccess
from .models import Task, TaskComment, TaskCounter, TaskEvent, TaskPriority, TaskStatus

FIELDS = ("title", "description", "notes", "priority", "due_date", "assignee_ids", "document_ids", "risk_ids", "rfi_ids")


def _bad(msg, code="validation_error", status=422):
    return DueError(msg, code=code, status_code=status)


def next_number(project) -> int:
    counter, _ = TaskCounter.objects.select_for_update().get_or_create(project=project)
    if counter.last == 0:
        counter.last = Task.objects.filter(project=project).aggregate(m=Max("number"))["m"] or 0
    counter.last += 1
    counter.save(update_fields=["last"])
    return counter.last


def path(task: Task) -> str:
    return f"/projects/{task.project.slug}/tasks?open={task.number}"


class Writer:
    """Validates a task payload against what the caller can see."""

    def __init__(self, ta: TaskAccess, room: Room):
        self.ta = ta
        self.room = room

    def _ids(self, data, key):
        v = data.get(key)
        if v is None:
            return None
        if not isinstance(v, list) or not all(isinstance(x, str) for x in v):
            raise _bad("A list of ids.", f"invalid_{key}")
        return list(dict.fromkeys(v))[:200]

    def clean(self, data, partial=False) -> dict:
        out = {}
        if "title" in data or not partial:
            title = clean_text(data.get("title") if isinstance(data.get("title"), str) else "")
            if not title:
                raise _bad("Give the task a title.", "title_required")
            out["title"] = title[:300]
        for f in ("description", "notes"):
            if f in data:
                out[f] = (data.get(f) or "").strip()[:20000] if isinstance(data.get(f), str | type(None)) else ""
        if "priority" in data:
            if data["priority"] not in TaskPriority.values:
                raise _bad("Pick a priority.", "invalid_priority")
            out["priority"] = data["priority"]
        if "due_date" in data:
            v = data.get("due_date")
            try:
                out["due_date"] = datetime.date.fromisoformat(v) if v else None
            except (TypeError, ValueError):
                raise _bad("Pick a valid date.", "invalid_due_date") from None
        if "status" in data and not partial:
            if data["status"] not in (TaskStatus.TODO, TaskStatus.IN_PROGRESS):
                raise _bad("New tasks start as To do or In progress.", "invalid_status")
            out["status"] = data["status"]
        ids = self._ids(data, "assignee_ids")
        if ids is not None:
            people = self.ta.people()
            if any(u not in people for u in ids):
                raise _bad("Assignees must be people on the project's teams.", "invalid_assignee")
            out["assignee_ids"] = ids
        ids = self._ids(data, "document_ids")
        if ids is not None:
            if any(i not in self.room.full for i in ids):
                raise _bad("Link documents you can open.", "invalid_document")
            out["document_ids"] = ids
        ids = self._ids(data, "risk_ids")
        if ids is not None:
            if ids and not can_use_register(self.ta.access, self.ta.membership):
                raise Forbidden("You can't link risks.")
            if Risk.objects.filter(project=self.ta.project, id__in=ids, deleted_at__isnull=True).count() != len(ids):
                raise _bad("Link risks from this project.", "invalid_risk")
            out["risk_ids"] = ids
        ids = self._ids(data, "rfi_ids")
        if ids is not None:
            visible = RfiAccess(self.ta.access, self.ta.membership).visible()
            if visible.filter(id__in=ids).count() != len(ids):
                raise _bad("Link requests you can see.", "invalid_rfi")
            out["rfi_ids"] = ids
        return out


def _apply_links(task, clean):
    if "assignee_ids" in clean:
        task.assignees.set(clean["assignee_ids"])
        task.followers.add(*clean["assignee_ids"])
    if "document_ids" in clean:
        task.documents.set(clean["document_ids"])
    if "risk_ids" in clean:
        task.risks.set(clean["risk_ids"])
    if "rfi_ids" in clean:
        task.rfis.set(clean["rfi_ids"])


def create(ta: TaskAccess, room: Room, user, data) -> Task:
    if not ta.can_create:
        raise Forbidden("Clients and vendors can't create tasks.")
    clean = Writer(ta, room).clean(data)
    with transaction.atomic():
        status = clean.get("status", TaskStatus.TODO)
        first = Task.objects.filter(project=ta.project, status=status, archived_at__isnull=True).order_by("position").first()
        task = Task.objects.create(
            project=ta.project, number=next_number(ta.project), created_by=user, status=status,
            position=(first.position - 1) if first else 0,
            **{k: v for k, v in clean.items() if k in ("title", "description", "notes", "priority", "due_date")},
        )
        _apply_links(task, clean)
        task.followers.add(user)
        TaskEvent.objects.create(task=task, actor=user, kind="created")
        assignees = clean.get("assignee_ids") or []
    transaction.on_commit(lambda: notify_assigned(task, user, assignees))
    return task


def update(ta: TaskAccess, room: Room, user, task: Task, data) -> Task:
    if not ta.can_edit(task):
        raise Forbidden("Only the task's creator or a task manager can edit it.")
    clean = Writer(ta, room).clean(data, partial=True)
    with transaction.atomic():
        task = Task.objects.select_for_update().get(pk=task.pk)
        before = set(task.assignees.values_list("id", flat=True))
        for k in ("title", "description", "notes", "priority", "due_date"):
            if k in clean:
                setattr(task, k, clean[k])
        task.save()
        _apply_links(task, clean)
        added = [u for u in clean.get("assignee_ids") or [] if u not in before]
        if "assignee_ids" in clean and set(clean["assignee_ids"]) != before:
            TaskEvent.objects.create(task=task, actor=user, kind="assigned", data={"added": added, "removed": sorted(before - set(clean["assignee_ids"]))})
    transaction.on_commit(lambda: notify_assigned(task, user, added))
    return task


def move(ta: TaskAccess, user, task: Task, status: str, position=None) -> Task:
    """Move on the board: a new column and/or a new place inside it."""
    if status not in TaskStatus.values:
        raise _bad("Pick a status.", "invalid_status")
    if not ta.can_move(task):
        raise Forbidden("Only the task's creator, assignees or a task manager can move it.")
    if (status == TaskStatus.DONE or task.status == TaskStatus.DONE) and status != task.status and not ta.can_edit(task):
        raise Forbidden("Only the task's creator or a task manager can approve or reopen it.")
    with transaction.atomic():
        task = Task.objects.select_for_update().get(pk=task.pk)
        old = task.status
        if isinstance(position, int | float) and not isinstance(position, bool):
            task.position = float(position)
        elif old != status:
            last = Task.objects.filter(project=task.project, status=status, archived_at__isnull=True).order_by("-position").first()
            task.position = (last.position + 1) if last else 0
        task.status = status
        if status == TaskStatus.DONE and old != TaskStatus.DONE:
            task.approved_at, task.approved_by = timezone.now(), user
        elif status != TaskStatus.DONE:
            task.approved_at, task.approved_by = None, None
        task.save()
        if old != status:
            TaskEvent.objects.create(task=task, actor=user, kind="status", data={"from": old, "to": status})
    if old != status:
        transaction.on_commit(lambda: notify_status(task, user, old))
    return task


def archive(ta: TaskAccess, user, task: Task, restore=False) -> Task:
    if not ta.can_edit(task):
        raise Forbidden("Only the task's creator or a task manager can archive it.")
    task.archived_at = None if restore else timezone.now()
    task.save(update_fields=["archived_at", "updated_at"])
    TaskEvent.objects.create(task=task, actor=user, kind="restored" if restore else "archived")
    return task


def mentions_in(ta: TaskAccess, body: str) -> list[str]:
    people = ta.people()
    if ta.external:
        ra = RfiAccess(ta.access, ta.membership)
        return [uid for _, uid in MENTION.findall(body) if uid in people and ra.sees_person(uid)]
    return [uid for _, uid in MENTION.findall(body) if uid in people]


def comment(ta: TaskAccess, user, task: Task, body: str) -> TaskComment:
    body = (body or "").strip() if isinstance(body, str) else ""
    if not body:
        raise _bad("Write something first.", "body_required")
    if len(body) > 20000:
        raise _bad("Keep comments under 20,000 characters.")
    mentioned = mentions_in(ta, body)
    with transaction.atomic():
        c = TaskComment.objects.create(task=task, author=user, body=body)
        c.mentions.set(mentioned)
        task.followers.add(user)
        Task.objects.filter(pk=task.pk).update(updated_at=timezone.now())
    transaction.on_commit(lambda: notify_comment(task, c, user, mentioned))
    return c


# -- notifications ------------------------------------------------------------------


def _visible_to(task: Task, ids) -> set[str]:
    """Only tell people who can open the task."""
    from apps.orgs.models import Membership as M
    from apps.projects.access import access_for

    out = set()
    for m in M.objects.filter(organization_id=task.project.organization_id, user_id__in=list(ids)).select_related("organization"):
        acc = access_for(m, task.project)
        if acc and TaskAccess(acc, m).visible().filter(pk=task.pk).exists():
            out.add(m.user_id)
    return out


def notify_assigned(task: Task, actor, user_ids):
    if not user_ids:
        return
    notify(
        _visible_to(task, user_ids), actor=actor, project=task.project, kind="task.assigned",
        title=f"Task #{task.number} is assigned to you", body=f"{actor.name}: {task.title}", url=path(task),
        email_subject=f"Task #{task.number} on {task.project.name} is assigned to you", action_label="Open the task",
    )


def notify_status(task: Task, actor, old):
    label = TaskStatus(task.status).label
    watchers = set(task.followers.values_list("id", flat=True)) | {task.created_by_id}
    notify(
        _visible_to(task, watchers), actor=actor, project=task.project, kind="task.status",
        title=f"{actor.name} moved task #{task.number} to {label}", body=task.title, url=path(task),
        action_label="Open the task",
    )


def notify_comment(task: Task, c: TaskComment, actor, mentioned):
    text = MENTION.sub(r"@\1", c.body)[:600]
    notify(
        _visible_to(task, mentioned), actor=actor, project=task.project, kind="task.mention", mention=True,
        title=f"{actor.name} mentioned you on task #{task.number}", body=text, url=path(task),
        email_heading="You were mentioned", action_label="Open the task",
    )
    watchers = (set(task.followers.values_list("id", flat=True)) | set(task.assignees.values_list("id", flat=True)) | {task.created_by_id}) - set(mentioned)
    notify(
        _visible_to(task, watchers), actor=actor, project=task.project, kind="task.comment",
        title=f"{actor.name} commented on task #{task.number}", body=text, url=path(task),
        action_label="Open the task",
    )
