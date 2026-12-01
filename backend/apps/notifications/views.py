"""The inbox (/api/v1/notifications) and its live feed (server-sent events)."""

import json
import time

from django.db import close_old_connections
from django.db.models import Q
from django.http import JsonResponse, StreamingHttpResponse
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.orgs.middleware import get_membership

from . import services
from .models import Notification

STREAM_SECONDS = 300  # the browser reconnects; a short life keeps workers free
PING_SECONDS = 15


def _scope(request):
    m = get_membership(request)
    org = m.organization_id if m else None
    return Notification.objects.filter(user=request.user).filter(Q(organization_id=org) | Q(organization__isnull=True))


class NotificationsView(APIView):
    def get(self, request):
        qs = _scope(request).select_related("actor", "project")
        if request.query_params.get("unread") == "1":
            qs = qs.filter(read_at__isnull=True)
        if request.query_params.get("mentions") == "1":
            qs = qs.filter(mention=True)
        before = request.query_params.get("before")
        if before:
            qs = qs.filter(created_at__lt=before)
        rows = list(qs[:31])
        return Response({
            "results": [services.payload(n) for n in rows[:30]],
            "has_more": len(rows) > 30,
            "unread": _scope(request).filter(read_at__isnull=True).count(),
        })


class ReadView(APIView):
    """POST {"ids": [...]} marks those read; {"all": true} marks everything."""

    def post(self, request):
        qs = _scope(request).filter(read_at__isnull=True)
        if not request.data.get("all"):
            ids = request.data.get("ids")
            if not isinstance(ids, list):
                ids = []
            qs = qs.filter(id__in=[i for i in ids if isinstance(i, str)])
        n = qs.update(read_at=timezone.now())
        unread = _scope(request).filter(read_at__isnull=True).count()
        services.publish(request.user.id, "read", {"unread": unread})
        return Response({"marked": n, "unread": unread})


class UnreadView(APIView):
    def post(self, request):
        ids = [i for i in (request.data.get("ids") or []) if isinstance(i, str)]
        _scope(request).filter(id__in=ids).update(read_at=None)
        unread = _scope(request).filter(read_at__isnull=True).count()
        services.publish(request.user.id, "read", {"unread": unread})
        return Response({"unread": unread})


def stream(request):
    """text/event-stream of the caller's notifications. Session-authenticated
    like the rest of the API; it closes after a few minutes and the browser's
    EventSource reconnects on its own."""
    if not request.user.is_authenticated:
        return JsonResponse({"code": "not_authenticated", "message": "Please sign in."}, status=401)
    user_id = request.user.id
    unread = _scope(request).filter(read_at__isnull=True).count()
    close_old_connections()

    def events():
        pubsub = services.client().pubsub(ignore_subscribe_messages=True)
        pubsub.subscribe(services.channel(user_id))
        try:
            yield "retry: 4000\n\n"
            yield f"event: hello\ndata: {json.dumps({'unread': unread})}\n\n"
            end = time.monotonic() + STREAM_SECONDS
            while time.monotonic() < end:
                msg = pubsub.get_message(timeout=PING_SECONDS)
                if not msg:
                    yield ": ping\n\n"
                    continue
                data = json.loads(msg["data"])
                yield f"event: {data['event']}\ndata: {json.dumps(data['data'])}\n\n"
        finally:
            pubsub.close()

    resp = StreamingHttpResponse(events(), content_type="text/event-stream")
    resp["Cache-Control"] = "no-cache, no-transform"
    resp["X-Accel-Buffering"] = "no"
    return resp
