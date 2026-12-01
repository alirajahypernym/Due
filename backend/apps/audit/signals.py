"""Admin changes and Django sign-in signals feed the audit trail."""

from django.contrib.admin.models import LogEntry
from django.contrib.auth.signals import user_logged_in, user_logged_out, user_login_failed
from django.db.models.signals import post_save
from django.dispatch import receiver

from . import adminsite  # noqa: F401 (connects the admin sign-in receiver)
from .services import record

ADMIN_ACTIONS = {1: "admin.added", 2: "admin.changed", 3: "admin.deleted"}


@receiver(post_save, sender=LogEntry)
def admin_change(sender, instance: LogEntry, created, **kwargs):
    if created:
        record(None, ADMIN_ACTIONS.get(instance.action_flag, "admin.action"), actor=instance.user,
               target=(instance.content_type.model if instance.content_type_id else "", instance.object_id or ""),
               data={"object": instance.object_repr[:200], "change": instance.get_change_message()[:500]})


@receiver(user_logged_in)
def logged_in(sender, request, user, **kwargs):
    record(request, "auth.signed_in", actor=user, organization_id="", target=("user", user.id))


@receiver(user_logged_out)
def logged_out(sender, request, user, **kwargs):
    if user is not None:
        record(request, "auth.signed_out", actor=user, organization_id="", target=("user", user.id))


@receiver(user_login_failed)
def login_failed(sender, credentials, request=None, **kwargs):
    # The address only, never the password; Django already masks it.
    record(request, "auth.sign_in_failed", organization_id="", data={"email": str(credentials.get("email") or credentials.get("username") or "")[:254]})
