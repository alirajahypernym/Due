"""Who may see and do what inside a project.

- Organization owners and admins act as project managers everywhere.
- Everyone else reaches a project only through a team they belong to, and
  gets the union of their teams' switches.
- A project the caller can't reach answers 404, never 403, so ids can't be
  probed across tenants."""

from dataclasses import dataclass, field

from django.http import Http404

from apps.orgs.models import MANAGER_ROLES

from .models import ALL_FLAGS, Project, Side, Team, TeamMember


@dataclass
class ProjectAccess:
    project: Project
    is_manager: bool
    flags: set[str] = field(default_factory=set)
    sides: set[str] = field(default_factory=set)
    team_ids: list[str] = field(default_factory=list)

    def can(self, flag: str) -> bool:
        return self.is_manager or flag in self.flags

    @property
    def side(self) -> str:
        if self.is_manager:
            return Side.NEUTRAL
        if len(self.sides) == 1:
            return next(iter(self.sides))
        return Side.NEUTRAL

    def as_dict(self):
        return {
            "is_manager": self.is_manager,
            "flags": sorted(ALL_FLAGS if self.is_manager else self.flags),
            "side": self.side,
            "team_ids": self.team_ids,
        }


def visible_projects(membership):
    qs = Project.objects.filter(organization_id=membership.organization_id)
    if membership.role in MANAGER_ROLES:
        return qs
    return qs.filter(teams__members__user_id=membership.user_id, teams__deleted_at__isnull=True).distinct()


def access_for(membership, project: Project) -> ProjectAccess | None:
    if project.organization_id != membership.organization_id:
        return None
    if membership.role in MANAGER_ROLES:
        teams = list(Team.objects.filter(project=project, members__user_id=membership.user_id))
        return ProjectAccess(project, True, set(ALL_FLAGS), {t.side for t in teams}, [t.id for t in teams])
    teams = list(Team.objects.filter(project=project, members__user_id=membership.user_id))
    if not teams:
        return None
    is_manager = any(t.is_managers for t in teams)
    flags = set(ALL_FLAGS) if is_manager else {f for t in teams for f in t.flags}
    return ProjectAccess(project, is_manager, flags, {t.side for t in teams}, [t.id for t in teams])


def get_project_access(request, key: str) -> ProjectAccess:
    """Look a project up by id or slug within the caller's organization."""
    membership = request.membership
    qs = Project.objects.filter(organization_id=membership.organization_id)
    project = qs.filter(id=key).first() or qs.filter(slug=key).first()
    access = access_for(membership, project) if project else None
    if access is None:
        raise Http404
    return access


def people_visible_to(membership, project) -> set[str] | None:
    """The user ids a caller may see on a project, or None for everyone.

    Clients and vendors are kept apart (bidders must not learn who the other bidders
    are): they see the organization's own people, themselves and their own teammates."""
    from apps.dataroom.room import EXTERNAL_ROLES
    from apps.orgs.models import Membership

    if membership is None or membership.role not in EXTERNAL_ROLES:
        return None
    internal = set(
        Membership.objects.filter(organization_id=project.organization_id).exclude(role__in=EXTERNAL_ROLES).values_list("user_id", flat=True)
    )
    my_teams = Team.objects.filter(project=project, members__user_id=membership.user_id, deleted_at__isnull=True)
    mates = set(TeamMember.objects.filter(team__in=my_teams).values_list("user_id", flat=True))
    return internal | mates | {membership.user_id}
