from django.contrib import admin

from .models import Activity, DocumentType, Item, ZipJob


@admin.register(DocumentType)
class DocumentTypeAdmin(admin.ModelAdmin):
    list_display = ["display_name", "name", "deleted_at"]
    search_fields = ["display_name", "name"]


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ["name", "kind", "project", "size", "deleted_at", "created_at"]
    list_filter = ["kind"]
    search_fields = ["name"]
    raw_id_fields = ["project", "parent", "created_by", "uploaded_by", "deletion", "document_type"]


@admin.register(Activity)
class ActivityAdmin(admin.ModelAdmin):
    list_display = ["created_at", "action", "item_name", "actor_email", "project"]
    list_filter = ["action"]
    readonly_fields = [f.name for f in Activity._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False  # the activity log is an audit trail


@admin.register(ZipJob)
class ZipJobAdmin(admin.ModelAdmin):
    list_display = ["id", "project", "user", "status", "file_count", "created_at"]
