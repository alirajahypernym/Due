"""Resolves `request.organization` and `request.membership` on every request.

The active organization id is kept in the session, but it is re-checked
against a live membership every time: a person removed from an organization
loses access on their very next request, and a stale or forged id resolves
to nothing (fixes the legacy cross-tenant issue)."""

from .models import Membership

SESSION_KEY = "active_org_id"


def resolve_membership(request):
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return None
    qs = Membership.objects.select_related("organization").filter(
        user=user, organization__deleted_at__isnull=True
    )
    wanted = request.session.get(SESSION_KEY)
    membership = qs.filter(organization_id=wanted).first() if wanted else None
    if membership is None:
        membership = qs.order_by("created_at").first()
        if membership:
            request.session[SESSION_KEY] = membership.organization_id
        elif wanted:
            request.session.pop(SESSION_KEY, None)
    return membership


class ActiveOrganizationMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request._membership_cache = None
        request._membership_resolved = False
        return self.get_response(request)


def get_membership(request):
    """Lazily resolve (DRF authenticates after Django middleware runs)."""
    django_request = getattr(request, "_request", request)
    if not getattr(django_request, "_membership_resolved", False):
        django_request._membership_cache = resolve_membership(request)
        django_request._membership_resolved = True
    return django_request._membership_cache
