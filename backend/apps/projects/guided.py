"""Guided set-up for the project kinds that need more than a name (legacy
CreateTenderProject, CreateAnswerQuestionnaireProject, CreateSelfAssessmentProject).

POST /projects/guided
  common:             kind, name, due_date, description, members [{user_id, manager}],
                      document_set_ids
  SEND_QUESTIONNAIRE: vendor_ids, questionnaire_set_ids, template_ids
  ANSWER_QUESTIONS:   requests [{question, details, priority}], questionnaire_set_ids, template_ids
  SELF_ASSESSMENT:    assessment_type, applicable_laws [names]

Everything happens in one transaction: a half-made project never stays behind.
"""

from __future__ import annotations

from django.db import transaction
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.exceptions import DueError, Forbidden
from apps.orgs.models import Membership
from apps.orgs.permissions import HasOrganization

from .access import access_for
from .models import Flag, ProjectKind, Side, Team, TeamMember, TransactionType
from .services import create_project

ASSESSMENT_TYPES = {"MODERN_SLAVERY": "Modern slavery"}
# The laws a self assessment can be run against; legacy offered these, with only the
# Australian act switched on.
LAWS = {
    "aus-modern-slavery-act-2018": "Australia: Modern Slavery Act 2018 (Cth)",
}
TRANSACTION = {
    ProjectKind.SEND_QUESTIONNAIRE: TransactionType.TENDER,
    ProjectKind.ANSWER_QUESTIONS: TransactionType.QUESTIONNAIRE,
    ProjectKind.SELF_ASSESSMENT: TransactionType.SELF_ASSESSMENT,
}
CONTRIBUTOR_FLAGS = [Flag.VIEW_ALL_ITEMS, Flag.UPLOAD_ALL_ITEMS, Flag.DOWNLOAD_ALL_ITEMS, Flag.VIEW_ALL_RFIS]


class GuidedProjectView(APIView):
    permission_classes = [HasOrganization]

    def post(self, request):
        from apps.knowledge.models import DocumentSet, DocumentSetLink
        from apps.knowledge.views import _copy_files, clean_questions
        from apps.dataroom import services as room_services
        from apps.dataroom.room import EXTERNAL_ROLES, Room
        from apps.rfi import services as rfi_services
        from apps.rfi.access import RfiAccess
        from apps.rfi.models import Vendor
        from apps.rfi.suppliers import deliver, gather_questions, parse_due

        if request.membership.role in EXTERNAL_ROLES:
            raise Forbidden("Clients and vendors can't create projects.")
        d, org = request.data, request.organization
        kind = d.get("kind")
        if kind not in TRANSACTION:
            raise serializers.ValidationError({"kind": "Choose a questionnaire, answer-questions or self-assessment project."})
        name = " ".join((d.get("name") or "").split())
        if not name:
            raise serializers.ValidationError({"name": "Name the project."})
        due = parse_due(d.get("due_date"))

        members = []
        for m in d.get("members") or []:
            uid = (m or {}).get("user_id")
            if uid == request.user.id:
                continue
            ms = Membership.objects.filter(organization=org, user_id=uid).first()
            if not ms:
                raise serializers.ValidationError({"members": "Add people from your organization."})
            members.append((ms, bool(m.get("manager")) and ms.role not in EXTERNAL_ROLES))
        doc_sets = list(DocumentSet.objects.filter(id__in=d.get("document_set_ids") or [], organization=org, deleted_at__isnull=True))

        sets, questions = [], []
        vendors = []
        if kind in (ProjectKind.SEND_QUESTIONNAIRE, ProjectKind.ANSWER_QUESTIONS):
            sets, questions = gather_questions(org, d.get("questionnaire_set_ids"), d.get("template_ids"))
        if kind == ProjectKind.ANSWER_QUESTIONS and d.get("requests"):
            questions += [({"question": q["question"], "details": q.get("details") or "", "priority": q.get("priority") or ""}, {}) for q in clean_questions(d["requests"])]
        if kind == ProjectKind.SEND_QUESTIONNAIRE:
            ids = list(dict.fromkeys(d.get("vendor_ids") or []))
            vendors = list(Vendor.objects.filter(organization=org, id__in=ids, deleted_at__isnull=True))
            if not vendors or len(vendors) != len(ids):
                raise serializers.ValidationError({"vendor_ids": "Choose the vendors to send it to."})
            if not questions:
                raise DueError("Choose at least one questionnaire with questions in it.", code="empty_questionnaire", status_code=422)
        assessment, laws = "", []
        if kind == ProjectKind.SELF_ASSESSMENT:
            assessment = d.get("assessment_type") or ""
            if assessment not in ASSESSMENT_TYPES:
                raise serializers.ValidationError({"assessment_type": "Choose what you're assessing."})
            names = list(dict.fromkeys(d.get("applicable_laws") or []))
            if not names or any(n not in LAWS for n in names):
                raise serializers.ValidationError({"applicable_laws": "Choose the laws that apply."})
            laws = [{"name": n, "display_name": LAWS[n]} for n in names]

        with transaction.atomic():
            project = create_project(organization=org, creator=request.user, name=name[:255], kind=kind, transaction_type=TRANSACTION[kind],
                                     description=(d.get("description") or "").strip(), target_date=due)
            if assessment:
                project.assessment_type, project.applicable_laws = assessment, laws
                project.save(update_fields=["assessment_type", "applicable_laws"])
            managers = Team.objects.get(project=project, is_managers=True)
            others = None
            for ms, as_manager in members:
                if as_manager:
                    team = managers
                else:
                    others = others or Team.objects.filter(project=project, is_managers=False).first() or Team.objects.create(
                        project=project, name="Contributors", side=Side.NEUTRAL, flags=[f.value for f in CONTRIBUTOR_FLAGS])
                    team = others
                TeamMember.objects.get_or_create(team=team, user_id=ms.user_id)

            access = access_for(request.membership, project)
            room = Room(access, request.membership)
            for s in doc_sets:
                folder = room_services.create_folder(room, request.user, None, s.name)
                _copy_files(room, request.user, s, folder, 0)
                DocumentSetLink.objects.create(set=s, project=project, folder=folder, version=s.version, attached_by=request.user)
                room = Room(access_for(request.membership, project), request.membership)

            invited, raised = 0, 0
            if kind == ProjectKind.SEND_QUESTIONNAIRE:
                invited = deliver(request, project, [(v.name, v.email, v) for v in vendors], sets, questions, due)
                raised = len(questions) * len(vendors)
            elif questions:
                ra = RfiAccess(access, request.membership)
                for q, source in questions:
                    rfi_services.create(ra, request.user, room, {**q, "due_date": due}, **source)
                raised = len(questions)
        return Response({"project": {"id": project.id, "slug": project.slug, "name": project.name}, "requests": raised, "invited": invited, "document_sets": len(doc_sets)}, status=201)


class GuidedOptionsView(APIView):
    """What the guided set-up offers: assessment types and laws."""

    permission_classes = [HasOrganization]

    def get(self, request):
        return Response({
            "assessment_types": [{"value": k, "label": v} for k, v in ASSESSMENT_TYPES.items()],
            "laws": [{"value": k, "label": v} for k, v in LAWS.items()],
        })
