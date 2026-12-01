"""Questionnaires inside a project's requests: the groups of requests raised from one
questionnaire set or template, and a vendor's "I've finished" submission of each.

GET  /projects/{key}/rfis/questionnaires          what the caller can see, with progress
POST /projects/{key}/rfis/questionnaires/submit   {set_id} or {template_id}

Ported from legacy RFI.SubmitQuestionnaire and GetQuestionnaireStatusForUser. Fixes:
a submission needs the caller to have requests from that questionnaire (legacy
accepted any id), and submitting twice is harmless instead of resending emails.
"""

from __future__ import annotations

from collections import defaultdict

from django.conf import settings
from django.db import IntegrityError, transaction
from rest_framework import serializers
from rest_framework.response import Response as R

from apps.core.mail import send_templated
from apps.notifications.services import notify
from apps.projects.services import project_managers

from .models import Response, Status, Submission
from .views import RfiView


def _key(rfi) -> tuple[str, str] | None:
    if rfi.source_set_id:
        return ("set", rfi.source_set_id)
    if rfi.source_template_id:
        return ("template", rfi.source_template_id)
    return None


class QuestionnairesView(RfiView):
    write = False

    def get(self, request, key):
        rows = list(self.ra.visible().select_related("source_set", "source_template", "vendor").prefetch_related("assignees"))
        groups: dict[tuple[str, str], dict] = {}
        answered_by: dict[str, set[str]] = defaultdict(set)
        for author, rfi_id in Response.objects.filter(rfi__in=rows, deleted_at__isnull=True, is_comment=False).values_list("author_id", "rfi_id"):
            answered_by[rfi_id].add(author)
        for r in rows:
            k = _key(r)
            if not k:
                continue
            g = groups.setdefault(k, {
                "kind": k[0], "id": k[1], "name": (r.source_set.name if r.source_set_id else r.source_template.name),
                "total": 0, "answered": 0, "approved": 0, "people": set(),
            })
            g["total"] += 1
            g["approved"] += r.status == Status.APPROVED
            g["answered"] += bool(answered_by.get(r.id)) or r.status in (Status.COMPLETED, Status.APPROVED)
            g["people"] |= {u.id for u in r.assignees.all()}
        subs = Submission.objects.filter(project=self.access.project).select_related("user")
        out = []
        for (kind, sid), g in groups.items():
            mine = [s for s in subs if s.user_id == request.user.id and ((kind == "set" and s.source_set_id == sid) or (kind == "template" and s.source_template_id == sid))]
            item = {k: v for k, v in g.items() if k != "people"}
            item["submitted_at"] = mine[0].submitted_at if mine else None
            if not self.ra.external:
                theirs = [s for s in subs if (kind == "set" and s.source_set_id == sid) or (kind == "template" and s.source_template_id == sid)]
                item["submissions"] = [{"user": {"id": s.user_id, "name": s.user.name, "email": s.user.email}, "submitted_at": s.submitted_at} for s in theirs]
            out.append(item)
        out.sort(key=lambda x: x["name"].lower())
        return R({"questionnaires": out, "can_submit": self.ra.external})


class SubmitView(RfiView):
    def post(self, request, key):
        set_id, template_id = request.data.get("set_id"), request.data.get("template_id")
        if bool(set_id) == bool(template_id):
            raise serializers.ValidationError({"set_id": "Name one questionnaire."})
        mine = self.ra.visible().filter(source_set_id=set_id) if set_id else self.ra.visible().filter(source_template_id=template_id)
        first = mine.select_related("source_set", "source_template").first()
        if first is None:
            raise serializers.ValidationError({"set_id": "You have no requests from that questionnaire here."})
        name = first.source_set.name if set_id else first.source_template.name
        project = self.access.project
        try:
            with transaction.atomic():
                sub = Submission.objects.create(project=project, user=request.user, source_set_id=set_id or None, source_template_id=template_id or None)
        except IntegrityError:
            sub = Submission.objects.get(project=project, user=request.user, source_set_id=set_id or None, source_template_id=template_id or None)
            return R({"submitted_at": sub.submitted_at, "already": True})
        user = request.user
        url = f"/projects/{project.slug}/requests"
        notify(
            project_managers(project) - {user.id}, actor=user, project=project, kind="rfi.questionnaire_submitted",
            title=f"{user.name} submitted “{name}”", body=f"Their answers to {name} on {project.name} are ready to review.",
            url=url, email_subject=f"{user.name} submitted {name} on {project.name}", action_label="Review the answers",
        )
        transaction.on_commit(lambda: send_templated(
            to=user.email, subject=f"You submitted {name}",
            heading="Thanks, your answers are in",
            body=f"You submitted {name} on {project.name}. The team will review your answers and may follow up with questions.",
            action_label="Open the project", action_url=f"{settings.FRONTEND_URL}{url}",
        ))
        return R({"submitted_at": sub.submitted_at, "already": False}, status=201)
