from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.core.exceptions import DueError

from .middleware import get_membership


class HasOrganization(BasePermission):
    """The caller has an active organization. Writes are refused while the
    organization is read-only (lapsed trial)."""

    message = "You're not a member of any organization yet."

    def has_permission(self, request, view):
        membership = get_membership(request)
        if membership is None:
            return False
        request.membership = membership
        request.organization = membership.organization
        if request.method not in SAFE_METHODS and membership.organization.is_read_only and not getattr(
            view, "allow_when_read_only", False
        ):
            raise DueError(
                "Your trial has ended. Choose a plan to keep working.", code="organization_read_only", status_code=402
            )
        return True


class IsOrgManager(HasOrganization):
    """Owners and admins."""

    message = "Only organization owners and admins can do this."

    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.membership.is_manager


class IsOrgInternal(HasOrganization):
    """Seated members (not clients or vendors)."""

    message = "Clients and vendors can't do this."

    def has_permission(self, request, view):
        from .models import SEATED_ROLES

        return super().has_permission(request, view) and request.membership.role in SEATED_ROLES
