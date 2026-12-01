"""Tasks under /api/v1/projects/{key}/tasks, and the overview at /api/v1/tasks."""

import datetime

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.response import Response as R
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.core.exceptions import Forbidden
from apps.dataroom.present import person
from apps.dataroom.views import RoomView
from apps.orgs.permissions import HasOrganization
from apps.projects.access import access_for, visible_projects
from apps.review.services import can_use_register
from apps.rfi.access import RfiAccess

from . import services
from .access import TaskAccess
from .models import Task, TaskComment, TaskStatus

PREFETCH = ("assignees", "documents", "risks", "rfis", "followers")


def task_dict(task: Task, ta: TaskAccess, room=None, rfi_ids=None, detail=False):
    followers = {f.id for f in task.followers.all()}
    d = {
        "id": task.id, "number": task.number, "title": task.title, "status": task.status, "priority": task.priority,
        "due_date": task.due_date, "position": task.position,
        "assignees": [person(u) for u in task.assignees.all()],
        "created_by": person(task.created_by), "created_at": task.created_at, "updated_at": task.updated_at,
        "approved_by": person(task.approved_by) if task.approved_by_id else None, "approved_at": task.approved_at,
        "archived_at": task.archived_at, "following": ta.user_id in followers,
        "comment_count": getattr(task, "comment_count", None),
        "links": {
            "documents": sum(1 for i in task.documents.all() if room is None or i.id in room.full),
            "risks": len(task.risks.all()) if can_use_register(ta.access, ta.membership) else 0,
            "rfis": sum(1 for r in task.rfis.all() if rfi_ids is None or r.id in rfi_ids),
        },
        "can": {"edit": ta.can_edit(task), "move": ta.can_edit(task) or any(u.id == ta.user_id for u in task.assignees.all()), "approve": ta.can_edit(task)},
    }
    if detail:
        d["description"], d["notes"] = task.description, task.notes
        d["followers"] = [person(u) for u in task.followers.all()]
        d["documents"] = [{"id": i.id, "name": i.name, "index": room.index_of(i.id)} for i in task.documents.all() if i.id in room.full]
        d["risks"] = [{"id": r.id, "reference": r.reference, "event": r.event or r.description[:120], "risk_level": r.risk_level, "status": r.status}
                      for r in task.risks.all() if r.deleted_at is None] if can_use_register(ta.access, ta.membership) else []
        d["rfis"] = [{"id": r.id, "number": r.number, "question": r.question[:200], "status": r.status} for r in task.rfis.all() if r.id in rfi_ids and r.deleted_at is None]
    return d


def comment_dict(c: TaskComment, user_id):
    return {"id": c.id, "body": c.body, "author": person(c.author), "created_at": c.created_at, "edited_at": c.edited_at, "mine": c.author_id == user_id}


class TaskView(RoomView):
    write = True

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        self.ta = TaskAccess(self.access, request.membership)

    def rfi_ids(self):
        return set(RfiAccess(self.access, self.request.membership).visible().values_list("id", flat=True))

    def _task(self, number, archived=None) -> Task:
        qs = Task.objects.filter(project=self.access.project)
        visible = self.ta.visible(archived)
        return get_object_or_404(qs.filter(pk__in=visible.values("pk")).select_related("created_by", "approved_by", "project").prefetch_related(*PREFETCH), number=number)

    def detail(self, task):
        room = self.room()
        d = task_dict(task, self.ta, room, self.rfi_ids(), detail=True)
        d["comments"] = [comment_dict(c, self.ta.user_id) for c in task.comments.filter(deleted_at__isnull=True).select_related("author")]
        d["events"] = [{"kind": e.kind, "data": e.data, "actor": person(e.actor), "created_at": e.created_at} for e in task.events.select_related("actor")]
        return d


class TasksView(TaskView):
    def get(self, request, key):
        p = request.query_params
        qs = self.ta.visible(archived=p.get("archived") == "1")
        if p.get("status"):
            qs = qs.filter(status__in=p["status"].split(","))
        if p.get("priority"):
            qs = qs.filter(priority__in=p["priority"].split(","))
        if p.get("assignee"):
            qs = qs.filter(assignees=request.user.id if p["assignee"] == "me" else p["assignee"])
        if p.get("q"):
            q = p["q"].strip()
            qs = qs.filter(Q(title__icontains=q) | Q(description__icontains=q) | (Q(number=int(q.lstrip("#"))) if q.lstrip("#").isdigit() else Q()))
        if p.get("due") == "overdue":
            qs = qs.filter(due_date__lt=timezone.localdate()).exclude(status=TaskStatus.DONE)
        qs = qs.select_related("created_by", "approved_by").prefetch_related(*PREFETCH).annotate(comment_count=Count("comments", filter=Q(comments__deleted_at__isnull=True), distinct=True))
        room = self.room()
        rfi_ids = self.rfi_ids()
        rows = [task_dict(t, self.ta, room, rfi_ids) for t in qs.order_by("position", "number")[:1000]]
        return R({"results": rows, "can_create": self.ta.can_create, "manages_all": self.ta.manages_all})

    def post(self, request, key):
        task = services.create(self.ta, self.room(), request.user, request.data)
        return R(self.detail(self._task(task.number)), status=201)


class TaskDetailView(TaskView):
    def get(self, request, key, number):
        return R(self.detail(self._task(number)))

    def patch(self, request, key, number):
        task = self._task(number, archived=False)
        services.update(self.ta, self.room(), request.user, task, request.data)
        return R(self.detail(self._task(number)))

    def delete(self, request, key, number):
        services.archive(self.ta, request.user, self._task(number, archived=False))
        return R(status=204)


class TaskActionView(TaskView):
    def post(self, request, key, number, action):
        task = self._task(number)
        if action == "follow":
            task.followers.add(request.user)
        elif action == "unfollow":
            task.followers.remove(request.user)
        elif action == "move":
            services.move(self.ta, request.user, task, request.data.get("status", task.status), request.data.get("position"))
        elif action == "approve":
            services.move(self.ta, request.user, task, TaskStatus.DONE)
        elif action == "reopen":
            if task.status != TaskStatus.DONE:
                raise services._bad("Only done tasks reopen.", "not_done", 409)
            services.move(self.ta, request.user, task, TaskStatus.IN_PROGRESS)
        elif action == "restore":
            services.archive(self.ta, request.user, task, restore=True)
        else:
            raise services._bad("Unknown action.", "unknown_action", 404)
        return R(self.detail(self._task(number)))


class CommentsView(TaskView):
    def post(self, request, key, number):
        task = self._task(number, archived=False)
        c = services.comment(self.ta, request.user, task, request.data.get("body"))
        return R(comment_dict(c, request.user.id), status=201)


class CommentView(TaskView):
    def _c(self, number, cid):
        task = self._task(number, archived=False)
        return get_object_or_404(TaskComment, pk=cid, task=task, deleted_at__isnull=True)

    def patch(self, request, key, number, cid):
        c = self._c(number, cid)
        if c.author_id != request.user.id:
            raise Forbidden("Only the author can edit this.")
        body = (request.data.get("body") or "").strip()
        if not body:
            raise services._bad("Write something first.", "body_required")
        c.body, c.edited_at = body[:20000], timezone.now()
        c.save(update_fields=["body", "edited_at"])
        return R(comment_dict(c, request.user.id))

    def delete(self, request, key, number, cid):
        c = self._c(number, cid)
        if c.author_id != request.user.id and not self.ta.manages_all:
            raise Forbidden("Only the author can delete this.")
        c.deleted_at = timezone.now()
        c.save(update_fields=["deleted_at"])
        return R(status=204)


class PeopleView(TaskView):
    def get(self, request, key):
        ids = self.ta.people()
        if self.ta.external:
            ra = RfiAccess(self.access, request.membership)
            ids = {u for u in ids if ra.sees_person(u)}
        return R({"people": [person(u) for u in User.objects.filter(id__in=ids).order_by("name")]})


class OverviewView(APIView):
    """Every task the caller can see across their projects (the /tasks page)."""

    permission_classes = [HasOrganization]

    def get(self, request):
        m = request.membership
        p = request.query_params
        today = timezone.localdate()
        rows, stats = [], {"total": 0, "mine": 0, "overdue": 0, "due_week": 0, **{s: 0 for s in TaskStatus.values}}
        projects = visible_projects(m).filter(archived_at__isnull=True)
        if p.get("project"):
            projects = projects.filter(Q(id=p["project"]) | Q(slug=p["project"]))
        for project in projects.order_by("name"):
            acc = access_for(m, project)
            if not acc:
                continue
            ta = TaskAccess(acc, m)
            qs = ta.visible().select_related("created_by", "approved_by", "project").prefetch_related(*PREFETCH)
            for t in qs:
                mine = any(u.id == m.user_id for u in t.assignees.all())
                overdue = t.due_date is not None and t.due_date < today and t.status != TaskStatus.DONE
                stats["total"] += 1
                stats[t.status] += 1
                stats["mine"] += mine and t.status != TaskStatus.DONE
                stats["overdue"] += overdue
                stats["due_week"] += t.due_date is not None and today <= t.due_date <= today + datetime.timedelta(days=7) and t.status != TaskStatus.DONE
                if p.get("assignee") == "me" and not mine:
                    continue
                if p.get("status") and t.status not in p["status"].split(","):
                    continue
                if p.get("due") == "overdue" and not overdue:
                    continue
                d = task_dict(t, ta)
                d["project"] = {"id": project.id, "name": project.name, "slug": project.slug}
                d["overdue"] = overdue
                rows.append(d)
        rows.sort(key=lambda r: (r["status"] == TaskStatus.DONE, r["due_date"] is None, r["due_date"] or datetime.date.max, -r["number"]))
        return R({"stats": stats, "results": rows[:500]})
