from django.db.models import OuterRef, Prefetch, Q, Subquery
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record as audit
from apps.core.exceptions import DueError, Forbidden
from apps.orgs.models import Membership, Role
from apps.orgs.permissions import HasOrganization, IsOrgInternal
from apps.orgs.serializers import PersonSerializer

from . import services
from .access import get_project_access, visible_projects
from .models import Flag, Project, ProjectVisit, Team, TeamMember, normalize_flags
from .serializers import (
    AddMemberSerializer,
    CreateProjectSerializer,
    ProjectSerializer,
    TeamSummarySerializer,
    TeamWriteSerializer,
)

TEAM_PREFETCH = Prefetch(
    "teams",
    queryset=Team.objects.prefetch_related(Prefetch("members", queryset=TeamMember.objects.select_related("user"))),
)


def _with_details(qs, user):
    last_visit = ProjectVisit.objects.filter(project=OuterRef("pk"), user=user).values("visited_at")[:1]
    return qs.select_related("creator").prefetch_related(TEAM_PREFETCH).annotate(my_last_visit=Subquery(last_visit))


class ProjectsView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        qs = visible_projects(request.membership)
        archived = request.query_params.get("archived")
        qs = qs.filter(archived_at__isnull=archived != "true")
        q = (request.query_params.get("search") or "").strip()
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(description__icontains=q))
        qs = _with_details(qs, request.user).order_by("-created_at")
        return Response(ProjectSerializer(qs, many=True, context={"request": request}).data)

    def post(self, request):
        if request.membership.role in (Role.CLIENT, Role.VENDOR):
            raise Forbidden("Clients and vendors can't create projects.")
        data = CreateProjectSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        project = services.create_project(organization=request.organization, creator=request.user, **data.validated_data)
        project = _with_details(Project.objects.filter(pk=project.pk), request.user).get()
        return Response(ProjectSerializer(project).data, status=201)


class RecentProjectsView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        qs = _with_details(visible_projects(request.membership).filter(archived_at__isnull=True), request.user)
        qs = qs.order_by("-my_last_visit", "-created_at")[:6]
        return Response(ProjectSerializer(qs, many=True, context={"request": request}).data)


class ProjectView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request, key):
        access = get_project_access(request, key)
        project = _with_details(Project.objects.filter(pk=access.project.pk), request.user).get()
        data = ProjectSerializer(project, context={"request": request}).data
        data["access"] = access.as_dict()
        return Response(data)

    def patch(self, request, key):
        access = get_project_access(request, key)
        if not access.is_manager:
            raise Forbidden("Only project managers can edit the project.")
        if access.project.is_archived:
            raise DueError("Restore the project before editing it.", code="project_archived", status_code=409)
        ser = ProjectSerializer(access.project, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return self.get(request, access.project.id)

    def delete(self, request, key):
        access = get_project_access(request, key)
        if not request.membership.is_manager:
            raise Forbidden("Only organization owners and admins can delete a project.")
        access.project.soft_delete()
        audit(request, "project.deleted", target=("project", access.project.id), data={"name": access.project.name})
        return Response(status=204)


class ProjectActionView(APIView):
    permission_classes = [HasOrganization]

    def post(self, request, key, action):
        access = get_project_access(request, key)
        project = access.project
        if action == "visit":
            ProjectVisit.objects.update_or_create(project=project, user=request.user, defaults={"visited_at": timezone.now()})
            return Response(status=204)
        if not access.is_manager:
            raise Forbidden("Only project managers can do this.")
        if action == "archive":
            project.archived_at = project.archived_at or timezone.now()
        elif action == "restore":
            project.archived_at = None
        else:
            raise Http404
        project.save(update_fields=["archived_at", "updated_at"])
        return Response(ProjectSerializer(_with_details(Project.objects.filter(pk=project.pk), request.user).get(), context={"request": request}).data)


def _team_qs(project):
    return project.teams.prefetch_related(Prefetch("members", queryset=TeamMember.objects.select_related("user"))).order_by(
        "-is_managers", "created_at"
    )


class TeamsView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request, key):
        from apps.dataroom.room import EXTERNAL_ROLES

        access = get_project_access(request, key)
        teams = _team_qs(access.project)
        # Clients and vendors see only their own teams: another bidder's team (its name
        # and its people) is confidential to them.
        if request.membership.role in EXTERNAL_ROLES and not access.is_manager:
            teams = teams.filter(members__user_id=request.user.id).distinct()
        return Response(TeamSummarySerializer(teams, many=True).data)

    def post(self, request, key):
        access = get_project_access(request, key)
        if not access.can(Flag.MANAGE_ALL_TEAMS):
            raise Forbidden("You can't manage teams in this project.")
        data = TeamWriteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if "name" not in data.validated_data:
            raise DueError("Give the team a name.", code="validation_error")
        team = Team.objects.create(
            project=access.project,
            name=data.validated_data["name"],
            side=data.validated_data.get("side", "NEUTRAL"),
            flags=normalize_flags(data.validated_data.get("flags", [])),
        )
        return Response(TeamSummarySerializer(team).data, status=201)


class TeamView(APIView):
    permission_classes = [HasOrganization]

    def _get(self, request, key, team_id, manage=True):
        access = get_project_access(request, key)
        if manage and not access.can(Flag.MANAGE_ALL_TEAMS):
            raise Forbidden("You can't manage teams in this project.")
        return access, get_object_or_404(Team, pk=team_id, project=access.project)

    def patch(self, request, key, team_id):
        _, team = self._get(request, key, team_id)
        data = TeamWriteSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if team.is_managers and ("name" in v or "flags" in v):
            raise DueError("The Managers team always has full access and keeps its name.", code="managers_team", status_code=409)
        for field in ("name", "side"):
            if field in v:
                setattr(team, field, v[field])
        if "flags" in v:
            team.flags = normalize_flags(v["flags"])
        team.save()
        return Response(TeamSummarySerializer(team).data)

    def delete(self, request, key, team_id):
        _, team = self._get(request, key, team_id)
        if team.is_managers:
            raise DueError("The Managers team can't be deleted.", code="managers_team", status_code=409)
        team.soft_delete()
        TeamMember.objects.filter(team=team).delete()
        return Response(status=204)


class TeamMembersView(APIView):
    permission_classes = [HasOrganization]

    def post(self, request, key, team_id):
        access = get_project_access(request, key)
        if not access.can(Flag.MANAGE_ALL_TEAMS):
            raise Forbidden("You can't manage teams in this project.")
        team = get_object_or_404(Team, pk=team_id, project=access.project)
        data = AddMemberSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        m = Membership.objects.filter(organization=request.organization, user_id=data.validated_data["user_id"]).first()
        if not m:
            raise DueError("Add this person to the organization first.", code="not_org_member", status_code=409)
        if team.is_managers and m.role in (Role.CLIENT, Role.VENDOR):
            raise DueError("Clients and vendors can't be project managers.", code="client_manager", status_code=409)
        TeamMember.objects.get_or_create(team=team, user_id=m.user_id)
        return Response(TeamSummarySerializer(_team_qs(access.project).get(pk=team.pk)).data, status=201)


class TeamMemberView(APIView):
    permission_classes = [HasOrganization]

    def delete(self, request, key, team_id, user_id):
        access = get_project_access(request, key)
        if not access.can(Flag.MANAGE_ALL_TEAMS):
            raise Forbidden("You can't manage teams in this project.")
        team = get_object_or_404(Team, pk=team_id, project=access.project)
        if team.is_managers and team.members.count() == 1 and team.members.filter(user_id=user_id).exists():
            raise DueError("A project needs at least one manager.", code="last_manager", status_code=409)
        TeamMember.objects.filter(team=team, user_id=user_id).delete()
        return Response(status=204)


class InvitablePeopleView(APIView):
    """Organization members who aren't in this team yet."""

    permission_classes = [HasOrganization]

    def get(self, request, key, team_id):
        access = get_project_access(request, key)
        team = get_object_or_404(Team, pk=team_id, project=access.project)
        taken = team.members.values_list("user_id", flat=True)
        qs = request.organization.memberships.select_related("user").exclude(user_id__in=taken)
        if team.is_managers:
            qs = qs.exclude(role__in=[Role.CLIENT, Role.VENDOR])
        return Response(
            [{"user": PersonSerializer(m.user).data, "role": m.role} for m in qs.order_by("user__name")]
        )


class CoverView(APIView):
    """A project's cover image, shown on its card. Project managers only."""

    permission_classes = [IsOrgInternal]

    def _access(self, request, key):
        access = get_project_access(request, key)
        if not access.is_manager:
            raise Forbidden("Only project managers can change the cover.")
        if access.project.is_archived:
            raise DueError("Archived projects can't be changed.", code="archived", status_code=409)
        return access

    def post(self, request, key):
        from apps.core.images import start

        access = self._access(request, key)
        return Response(start(f"{access.project.organization_id}/projects/{access.project.id}/cover", request.data), status=201)

    def put(self, request, key):
        from apps.core.images import finish

        access = self._access(request, key)
        p = access.project
        p.cover_image_key = finish(f"{p.organization_id}/projects/{p.id}/cover", request.data.get("key"))
        p.save(update_fields=["cover_image_key", "updated_at"])
        from apps.core.images import url

        return Response({"cover_url": url(p.cover_image_key)})

    def delete(self, request, key):
        access = self._access(request, key)
        p = access.project
        p.cover_image_key = ""
        p.save(update_fields=["cover_image_key", "updated_at"])
        return Response(status=204)
