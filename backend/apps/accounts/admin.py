from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ["-created_at"]
    list_display = ["email", "name", "is_verified", "is_staff", "created_at"]
    search_fields = ["email", "name"]
    fieldsets = (
        (None, {"fields": ("email", "name", "password")}),
        ("Status", {"fields": ("email_verified_at", "is_active", "is_staff", "is_superuser")}),
    )
    add_fieldsets = ((None, {"fields": ("email", "name", "password1", "password2")}),)
    list_filter = ["is_staff", "is_active"]
    filter_horizontal = []

    @admin.display(boolean=True)
    def is_verified(self, obj):
        return obj.is_verified


from .models import Passkey, TotpDevice, UserSession  # noqa: E402


@admin.register(UserSession)
class UserSessionAdmin(admin.ModelAdmin):
    """Where people are signed in. "Sign out" ends the session server-side."""

    list_display = ["user", "ip", "user_agent", "created_at", "last_seen_at"]
    search_fields = ["user__email", "ip"]
    readonly_fields = ["user", "ip", "user_agent", "created_at", "last_seen_at"]
    exclude = ["session_key"]
    actions = ["sign_out"]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Sign out the selected sessions")
    def sign_out(self, request, queryset):
        from .security import end_session

        for s in queryset:
            end_session(s)


@admin.register(TotpDevice)
class TotpDeviceAdmin(admin.ModelAdmin):
    """Support path for a lost phone: delete the device after verifying the
    person out of band; they sign in with a recovery code or set it up again."""

    list_display = ["user", "confirmed_at", "created_at"]
    search_fields = ["user__email"]
    exclude = ["secret_encrypted", "last_step"]
    readonly_fields = ["user", "confirmed_at", "created_at"]

    def has_add_permission(self, request):
        return False


@admin.register(Passkey)
class PasskeyAdmin(admin.ModelAdmin):
    list_display = ["user", "name", "created_at", "last_used_at"]
    search_fields = ["user__email", "name"]
    readonly_fields = ["user", "name", "created_at", "last_used_at", "backed_up"]
    exclude = ["public_key", "credential_id", "sign_count", "transports"]

    def has_add_permission(self, request):
        return False
