"""Who sees and does what with tasks.

- Managers and teams with viewAllTasks see every task; anyone else sees the
  tasks they created, are assigned to or follow.
- Clients and vendors only ever see tasks they created or are assigned to.
- Editing a task's fields needs its creator or manageAllTasks. Assignees can
  move it along the board up to "Ready for review" and comment.
- Approving (DONE), reopening, archiving and restoring need the creator or
  manageAllTasks."""

from django.db.models import Q

from apps.dataroom.room import EXTERNAL_ROLES
from apps.projects.models import Flag, TeamMember

from .models import Task


class TaskAccess:
    def __init__(self, access, membership):
        self.access = access
        self.project = access.project
        self.user_id = membership.user_id
        self.membership = membership
        self.external = membership.role in EXTERNAL_ROLES and not access.is_manager
        self.manages_all = access.is_manager or access.can(Flag.MANAGE_ALL_TASKS)
        self.sees_all = (self.manages_all or access.can(Flag.VIEW_ALL_TASKS)) and not self.external
        self.can_create = not self.external or access.is_manager

    def visible(self, archived: bool | None = False):
        """archived: False (live), True (archived) or None (both)."""
        qs = Task.objects.filter(project=self.project)
        if archived is not None:
            qs = qs.filter(archived_at__isnull=not archived)
        if not self.sees_all:
            mine = Q(created_by_id=self.user_id) | Q(assignees=self.user_id)
            if not self.external:
                mine |= Q(followers=self.user_id)
            qs = qs.filter(mine).distinct()
        return qs

    def can_edit(self, task: Task) -> bool:
        return self.manages_all or task.created_by_id == self.user_id

    def can_move(self, task: Task) -> bool:
        return self.can_edit(task) or task.assignees.filter(id=self.user_id).exists()

    def people(self) -> set[str]:
        """Who can be assigned or mentioned: people on the project's teams."""
        return set(TeamMember.objects.filter(team__project=self.project, team__deleted_at__isnull=True).values_list("user_id", flat=True))
