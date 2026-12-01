from django.contrib import admin

from .models import Project, Team


class TeamInline(admin.TabularInline):
    model = Team
    extra = 0
    fields = ["name", "side", "is_managers", "flags"]


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ["name", "organization", "kind", "transaction_type", "archived_at", "created_at"]
    search_fields = ["name", "slug"]
    list_filter = ["kind", "transaction_type"]
    inlines = [TeamInline]
    raw_id_fields = ["organization", "creator"]
