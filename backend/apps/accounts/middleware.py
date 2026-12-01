"""Keeps the "where you're signed in" list current (at most once a minute
per session, after the response, so it never slows a request)."""

from django.core.cache import cache
from django.utils import timezone

from apps.audit.services import client_ip

from .models import UserSession


class SessionTrackingMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        user = getattr(request, "user", None)
        session = getattr(request, "session", None)
        key = session.session_key if session is not None else None
        if key and user is not None and user.is_authenticated and response.status_code < 400 and cache.add(f"seen:{key}", 1, 60):
            UserSession.objects.update_or_create(
                session_key=key,
                defaults={"user": user, "ip": client_ip(request), "user_agent": request.META.get("HTTP_USER_AGENT", "")[:300], "last_seen_at": timezone.now()},
            )
        return response
