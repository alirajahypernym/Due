"""One way to tell people about things: `notify()`.

It applies each person's settings (level, email, own activity), stores the
in-app notification, pushes it to their open tabs over Redis, and queues the
email. Pushing and email run after the transaction commits, so nobody hears
about a change that was rolled back."""

import json
import logging

import redis
from django.conf import settings
from django.db import transaction

from apps.accounts.models import NotificationSettings, User
from apps.core.mail import send_templated

from .models import Notification

log = logging.getLogger(__name__)
_redis = None


def client():
    global _redis
    if _redis is None:
        _redis = redis.Redis.from_url(settings.REDIS_URL)
    return _redis


def channel(user_id: str) -> str:
    return f"due:notify:{user_id}"


def payload(n: Notification) -> dict:
    return {
        "id": n.id,
        "kind": n.kind,
        "title": n.title,
        "body": n.body,
        "url": n.url,
        "mention": n.mention,
        "read": n.read_at is not None,
        "created_at": n.created_at.isoformat(),
        "organization_id": n.organization_id,
        "project": {"id": n.project_id, "name": n.project.name} if n.project_id else None,
        "actor": {"id": n.actor_id, "name": n.actor.name, "email": n.actor.email} if n.actor_id else None,
    }


def publish(user_id: str, event: str, data: dict):
    try:
        client().publish(channel(user_id), json.dumps({"event": event, "data": data}))
    except redis.RedisError:  # the inbox still has it; live delivery is best effort
        log.warning("notification push failed", exc_info=True)


def notify(recipients, *, actor, kind, title, body="", url="", project=None, organization=None, mention=False,
           email_subject=None, email_heading=None, action_label="Open in Due", email=True):
    """Tell `recipients` (users or ids) about something `actor` did.

    Level "none" hears nothing; "mentions" hears only `mention=True` events.
    The actor hears about their own action only with "own activity" on."""
    ids = {r.id if hasattr(r, "id") else r for r in recipients if r}
    if not ids:
        return []
    organization = organization or (project.organization if project else None)
    prefs = {s.user_id: s for s in NotificationSettings.objects.filter(user_id__in=ids)}
    users = User.objects.filter(id__in=ids, is_active=True)
    rows, mail_to = [], []
    for u in users:
        ns = prefs.get(u.id)
        level = ns.level if ns else "everything"
        if level == "none" or (level == "mentions" and not mention):
            continue
        if actor and u.id == actor.id and not (ns and ns.own_activity):
            continue
        rows.append(Notification(user=u, organization=organization, project=project, actor=actor if actor else None,
                                 kind=kind, title=title[:300], body=body[:2000], url=url, mention=mention))
        if email and (ns is None or ns.email):
            mail_to.append(u.email)
    Notification.objects.bulk_create(rows)

    def after():
        for n in rows:
            publish(n.user_id, "notification", payload(n))
        for to in mail_to:
            send_templated(
                to=to,
                subject=email_subject or title,
                heading=email_heading or title,
                body=body[:600],
                action_label=action_label if url else None,
                action_url=f"{settings.FRONTEND_URL}{url}" if url else None,
            )

    transaction.on_commit(after)
    return rows
