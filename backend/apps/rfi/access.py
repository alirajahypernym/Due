"""Who sees and does what with RFIs (the v3 rules).

- Managers and teams with viewAllRFIs / manageAllRFIs see every RFI;
  anyone else sees what they or a teammate created, are assigned to, or
  whose audience holds one of their teams.
- Externals (clients, vendors) never see an RFI created by another external
  they share no team with, and read others' answers only when they may see
  the author and the answer isn't an internal note.
- Managing (status, assignees, audience, approval, delete) needs a manager
  or manageAllRFIs; creating needs createRFIs (or more). A creator edits
  their own RFI until it's approved."""

from django.db.models import Q

from apps.dataroom.room import EXTERNAL_ROLES
from apps.orgs.models import Membership
from apps.projects.models import Flag, TeamMember

from .models import Response, Rfi, Status


class RfiAccess:
    def __init__(self, access, membership):
        self.access = access
        self.project = access.project
        self.user_id = membership.user_id
        self.external = membership.role in EXTERNAL_ROLES and not access.is_manager
        self.manages_all = access.is_manager or access.can(Flag.MANAGE_ALL_RFIS)
        self.sees_all = self.manages_all or access.can(Flag.VIEW_ALL_RFIS)
        self.can_create = self.manages_all or access.can(Flag.CREATE_RFIS)
        self.team_ids = list(access.team_ids)
        self.teammates = set(
            TeamMember.objects.filter(team_id__in=self.team_ids, team__deleted_at__isnull=True).values_list("user_id", flat=True)
        )
        self.internal = set(
            Membership.objects.filter(organization_id=self.project.organization_id).exclude(role__in=EXTERNAL_ROLES).values_list("user_id", flat=True)
        )

    def sees_person(self, user_id) -> bool:
        if not self.external:
            return True
        return user_id == self.user_id or user_id in self.internal or user_id in self.teammates

    def visible(self):
        qs = Rfi.objects.filter(project=self.project, deleted_at__isnull=True)
        if not self.sees_all:
            # A request is also shown to the creator's teammates: the request form promises
            # "Only your team and assignees" when no audience is chosen.
            qs = qs.filter(
                Q(created_by_id=self.user_id) | Q(created_by_id__in=self.teammates) | Q(assignees=self.user_id) | Q(audience__in=self.team_ids)
            ).distinct()
        if self.external:
            allowed = self.internal | self.teammates | {self.user_id}
            qs = qs.filter(created_by_id__in=allowed)
        return qs

    def can_edit(self, rfi: Rfi) -> bool:
        if self.manages_all:
            return True
        return rfi.created_by_id == self.user_id and rfi.status != Status.APPROVED

    def responses(self, rfi: Rfi):
        qs = rfi.responses.filter(deleted_at__isnull=True).select_related("author").prefetch_related("documents")
        if not self.external:
            return list(qs)
        return [
            r for r in qs
            if r.author_id == self.user_id or (r.visibility == Response.PUBLIC and self.sees_person(r.author_id))
        ]
