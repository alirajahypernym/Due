from django.contrib import admin

from .models import Task


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ["number", "title", "project", "status", "priority", "due_date", "archived_at"]
    list_filter = ["status", "priority"]
    search_fields = ["title"]
    raw_id_fields = ["project", "created_by", "approved_by"]
    filter_horizontal = []
    exclude = ["assignees", "followers", "documents", "risks", "rfis"]
