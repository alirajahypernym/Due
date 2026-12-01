"""Organizations (tenants), their members and invitations."""

from datetime import timedelta

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.models import IdField, SoftDeleteModel, TimestampedModel


class Plan(models.TextChoices):
    TRIAL = "TRIAL", "Trial"
    TEAMS = "TEAMS", "Teams"
    ENTERPRISE = "ENTERPRISE", "Enterprise"


class Role(models.TextChoices):
    OWNER = "OWNER", "Owner"
    ADMIN = "ADMIN", "Admin"
    MEMBER = "MEMBER", "Member"
    CLIENT = "CLIENT", "Client"
    VENDOR = "VENDOR", "Vendor"


# Clients and vendors are invited free and never take a seat.
SEATED_ROLES = (Role.OWNER, Role.ADMIN, Role.MEMBER)
MANAGER_ROLES = (Role.OWNER, Role.ADMIN)


class Organization(TimestampedModel, SoftDeleteModel):
    id = IdField()
    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=255, unique=True)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="owned_organizations")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    plan = models.CharField(max_length=16, choices=Plan.choices, default=Plan.TRIAL)
    max_seats = models.PositiveIntegerField(default=10)
    trial_ends_at = models.DateTimeField(null=True, blank=True)
    stripe_customer_id = models.CharField(max_length=255, blank=True)
    logo_key = models.CharField(max_length=512, blank=True)
    use_cases = models.JSONField(default=list, blank=True)

    class Meta:
        db_table = "organizations"

    def __str__(self):
        return self.name

    @property
    def seats_used(self) -> int:
        held = self.memberships.filter(role__in=SEATED_ROLES).count()
        pending = self.invitations.pending().filter(role__in=SEATED_ROLES).count()
        return held + pending

    @property
    def trial_days_left(self) -> int | None:
        if self.plan != Plan.TRIAL or not self.trial_ends_at:
            return None
        return max(0, (self.trial_ends_at - timezone.now()).days)

    @property
    def is_read_only(self) -> bool:
        """A lapsed trial keeps everything readable but refuses writes."""
        return self.plan == Plan.TRIAL and self.trial_ends_at is not None and self.trial_ends_at < timezone.now()

    def start_trial(self):
        self.trial_ends_at = timezone.now() + timedelta(days=settings.TRIAL_DAYS)


class Membership(TimestampedModel):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    role = models.CharField(max_length=16, choices=Role.choices)

    class Meta:
        db_table = "organization_memberships"
        constraints = [models.UniqueConstraint(fields=["organization", "user"], name="uq_membership")]

    @property
    def is_manager(self) -> bool:
        return self.role in MANAGER_ROLES


class InvitationQuerySet(models.QuerySet):
    def pending(self):
        return self.filter(status=Invitation.Status.PENDING, expires_at__gt=timezone.now())


class Invitation(TimestampedModel):
    class Status(models.TextChoices):
        PENDING = "PENDING"
        ACCEPTED = "ACCEPTED"
        DECLINED = "DECLINED"
        REVOKED = "REVOKED"

    id = IdField()
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="invitations")
    email = models.EmailField()
    name = models.CharField(max_length=255, blank=True)
    role = models.CharField(max_length=16, choices=Role.choices)
    invited_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    expires_at = models.DateTimeField()
    responded_at = models.DateTimeField(null=True, blank=True)
    # Project teams the person joins on accepting (for example a supplier asked to answer
    # a questionnaire). Only teams of this organization's live projects are honoured.
    team_ids = models.JSONField(default=list, blank=True)

    objects = InvitationQuerySet.as_manager()

    class Meta:
        db_table = "organization_invitations"
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "email"],
                condition=Q(status="PENDING"),
                name="uq_pending_invitation",
            )
        ]

    @property
    def is_open(self) -> bool:
        return self.status == self.Status.PENDING and self.expires_at > timezone.now()
