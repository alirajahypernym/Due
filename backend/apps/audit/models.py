"""The audit trail: who did what security- or money-relevant thing, when and
from where. Rows are append-only: they can't be edited or deleted through
the app or the admin (legacy let admins purge logs)."""

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import IdField


class AppendOnly(Exception):
    pass


class AuditEvent(models.Model):
    id = IdField()
    at = models.DateTimeField(default=timezone.now, db_index=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    actor_email = models.CharField(max_length=254, blank=True)  # kept if the account is later removed
    organization_id = models.CharField(max_length=40, blank=True, db_index=True)
    action = models.CharField(max_length=80, db_index=True)
    target_type = models.CharField(max_length=40, blank=True)
    target_id = models.CharField(max_length=255, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    data = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "audit_events"
        ordering = ["-at"]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise AppendOnly("Audit events can't be changed.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise AppendOnly("Audit events can't be deleted.")
