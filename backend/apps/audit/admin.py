from django.contrib import admin

from .models import AuditEvent


@admin.register(AuditEvent)
class AuditEventAdmin(admin.ModelAdmin):
    """Read-only for everyone, superusers included."""

    list_display = ["at", "action", "actor_email", "organization_id", "target_type", "target_id", "ip"]
    list_filter = ["action"]
    search_fields = ["actor_email", "action", "target_id", "ip", "organization_id"]
    date_hierarchy = "at"
    readonly_fields = [f.name for f in AuditEvent._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
