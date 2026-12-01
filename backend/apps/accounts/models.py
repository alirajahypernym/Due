"""People who sign in to Due. A person can belong to several organizations;
the active one lives on their session, not on this row."""

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.utils import timezone

from apps.core.models import IdField


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("Email is required")
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.update(is_staff=True, is_superuser=True, email_verified_at=timezone.now())
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    id = IdField()
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=255)
    avatar_key = models.CharField(max_length=512, blank=True)
    google_id = models.CharField(max_length=255, blank=True, db_index=True)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    theme = models.CharField(
        max_length=8, default="system", choices=[("system", "System"), ("light", "Light"), ("dark", "Dark")]
    )
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name"]

    class Meta:
        db_table = "users"

    def __str__(self):
        return self.email

    @property
    def is_verified(self) -> bool:
        return self.email_verified_at is not None

    @property
    def initials(self) -> str:
        parts = [p for p in self.name.split() if p]
        if not parts:
            return self.email[:1].upper()
        return (parts[0][0] + (parts[-1][0] if len(parts) > 1 else "")).upper()


class NotificationSettings(models.Model):
    """What a person is told about, per legacy `user_notification_settings`."""

    LEVELS = [("everything", "Everything"), ("mentions", "Mentions only"), ("none", "Nothing")]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="notification_settings", primary_key=True)
    level = models.CharField(max_length=16, choices=LEVELS, default="everything")
    email = models.BooleanField(default=True)
    own_activity = models.BooleanField(default=False)

    class Meta:
        db_table = "user_notification_settings"


# -- second factors and sessions ---------------------------------------------------


class TotpDevice(models.Model):
    """An authenticator app. The secret is encrypted at rest; `last_step` is
    the last accepted 30-second window, so a code can't be replayed."""

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="totp", primary_key=True)
    secret_encrypted = models.TextField()
    confirmed_at = models.DateTimeField(null=True, blank=True)
    last_step = models.BigIntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "user_totp_devices"


class RecoveryCode(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="recovery_codes")
    code_hash = models.CharField(max_length=64)
    used_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "user_recovery_codes"


class Passkey(models.Model):
    id = IdField()
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="passkeys")
    name = models.CharField(max_length=80)
    credential_id = models.CharField(max_length=1024, unique=True)  # base64url
    public_key = models.BinaryField()
    sign_count = models.BigIntegerField(default=0)
    transports = models.JSONField(default=list, blank=True)
    backed_up = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    last_used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "user_passkeys"
        ordering = ["created_at"]


class UserSession(models.Model):
    """A signed-in browser, so people can see where they're signed in and
    sign a device out. The raw session key never leaves the server."""

    id = IdField()
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sessions")
    session_key = models.CharField(max_length=64, unique=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    last_seen_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "user_sessions"
        ordering = ["-last_seen_at"]
