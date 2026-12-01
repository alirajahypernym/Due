import logging

from .models import AuditEvent

log = logging.getLogger(__name__)


def client_ip(request) -> str | None:
    if request is None:
        return None
    from django.conf import settings

    meta = getattr(request, "META", {})
    # Each trusted proxy (the load balancer) appends the address it saw, so
    # the client is the hop that many places from the right. The left of the
    # header is whatever the client sent and can't be trusted.
    hops = [h.strip() for h in meta.get("HTTP_X_FORWARDED_FOR", "").split(",") if h.strip()]
    n = getattr(settings, "TRUSTED_PROXY_COUNT", 0)
    if n and len(hops) >= n:
        return hops[-n]
    return meta.get("REMOTE_ADDR") or None


def record(request, action: str, *, actor=None, organization_id=None, target=("", ""), data=None):
    """Append one audit event. Never fails the request it describes."""
    try:
        user = actor or (getattr(request, "user", None) if request is not None else None)
        if user is not None and not getattr(user, "is_authenticated", False):
            user = None
        if organization_id is None and request is not None:
            org = getattr(request, "organization", None) or getattr(getattr(request, "_request", None), "organization", None)
            organization_id = org.id if org else ""
        AuditEvent.objects.create(
            actor=user, actor_email=user.email if user else "", organization_id=organization_id or "",
            action=action, target_type=target[0] or "", target_id=str(target[1] or "")[:255],
            ip=client_ip(request), user_agent=(request.META.get("HTTP_USER_AGENT", "")[:300] if request is not None else ""),
            data=data or {},
        )
    except Exception:  # noqa: BLE001
        log.exception("audit write failed for %s", action)
