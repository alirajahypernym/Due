"""Requests for information (RFIs) and the vendors they can be sent to.

An RFI is numbered per project, and the number is never reused. It moves
NOT_STARTED → IN_PROGRESS (first answer) → COMPLETED (answered, waiting for
approval) → APPROVED (one answer accepted). Only a reopen leaves APPROVED.
Who sees it: managers and teams that see every RFI, its creator, its
assignees, and the teams in its audience."""

from django.conf import settings
from django.db import models
from django.db.models import Q

from django.utils import timezone

from apps.core.models import IdField
from apps.dataroom.models import Item
from apps.orgs.models import Organization
from apps.projects.models import Project, Team


class Vendor(models.Model):
    """A supplier the organization runs due diligence on."""

    id = IdField()
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="vendors")
    name = models.CharField(max_length=255)
    abn = models.CharField("Business number", max_length=64, blank=True)
    address = models.TextField(blank=True)
    contact_person = models.CharField(max_length=255, blank=True)
    email = models.EmailField()
    goods_and_services = models.TextField(blank=True)
    category = models.CharField(max_length=255, blank=True)
    risk_level = models.CharField(max_length=8, blank=True)  # LOW / MEDIUM / HIGH
    # A supplier further down some vendor's supply chain. It has a vendor record so the
    # requests sent to it are tracked like any vendor's, but it isn't listed among vendors.
    is_supplier = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "vendors"
        ordering = ["name"]


class Certificate(models.TextChoices):
    ISO_9001 = "ISO_9001", "ISO 9001"
    ISO_14001 = "ISO_14001", "ISO 14001"
    OHSAS_18001 = "OHSAS_18001", "OHSAS 18001"


class Supplier(models.Model):
    """One link in a vendor's supply chain: a supplier to the vendor (parent empty) or to
    another supplier in the same chain."""

    id = IdField()
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="suppliers")
    root = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name="chain")
    vendor = models.ForeignKey(Vendor, on_delete=models.PROTECT, related_name="supplier_entries")
    parent = models.ForeignKey("self", on_delete=models.SET_NULL, null=True, blank=True, related_name="children")
    name = models.CharField(max_length=255)
    email = models.EmailField()
    address = models.TextField(blank=True)
    category = models.TextField(blank=True)
    goods = models.TextField("Goods and services supplied", blank=True)
    workforce_size = models.PositiveIntegerField(null=True, blank=True)
    certificates = models.JSONField(default=list, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "suppliers"
        ordering = ["name"]
        indexes = [models.Index(fields=["root", "deleted_at"], name="suppliers_chain")]


class Category(models.Model):
    """The shared RFI category set (project NULL) plus a project's own."""

    id = models.CharField(max_length=64, primary_key=True)
    name = models.CharField(max_length=255)
    parent = models.ForeignKey("self", on_delete=models.CASCADE, null=True, blank=True, related_name="subcategories")
    project = models.ForeignKey(Project, on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    order = models.IntegerField(default=0)

    class Meta:
        db_table = "rfi_categories"
        ordering = ["order", "name"]


class Status(models.TextChoices):
    NOT_STARTED = "NOT_STARTED", "Not started"
    IN_PROGRESS = "IN_PROGRESS", "In progress"
    COMPLETED = "COMPLETED", "Awaiting approval"
    APPROVED = "APPROVED", "Approved"


class Priority(models.TextChoices):
    LOW = "LOW", "Low"
    MEDIUM = "MEDIUM", "Medium"
    HIGH = "HIGH", "High"


class MeetsCriteria(models.TextChoices):
    YES = "YES", "Yes"
    PARTIALLY = "PARTIALLY", "Partially"
    NO = "NO", "No"


class Rfi(models.Model):
    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="rfis")
    number = models.PositiveIntegerField()
    question = models.TextField()
    details = models.TextField(blank=True)
    priority = models.CharField(max_length=8, choices=Priority.choices, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.NOT_STARTED)
    due_date = models.DateField(null=True, blank=True)
    categories = models.ManyToManyField(Category, blank=True, related_name="+", db_table="rfi_category_links")
    assignees = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="assigned_rfis", db_table="rfi_assignees")
    audience = models.ManyToManyField(Team, blank=True, related_name="+", db_table="rfi_audience")
    followers = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="followed_rfis", db_table="rfi_followers")
    documents = models.ManyToManyField(Item, blank=True, related_name="rfis", db_table="rfi_documents")
    approved_at = models.DateTimeField(null=True, blank=True)
    accepted_answer = models.ForeignKey("Response", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    vendor = models.ForeignKey(Vendor, on_delete=models.SET_NULL, null=True, blank=True, related_name="rfis")
    source_template = models.ForeignKey("review.Template", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    source_set = models.ForeignKey("knowledge.QuestionnaireSet", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    # Assessment (the RFI analysis): how the accepted answer measures up.
    assessment_criteria = models.TextField(blank=True)
    meets_criteria = models.CharField(max_length=10, choices=MeetsCriteria.choices, blank=True)
    risk_rating = models.CharField(max_length=8, choices=Priority.choices, blank=True)
    weight = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    notes = models.TextField(blank=True)
    recommendation = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "rfis"
        ordering = ["number"]
        constraints = [models.UniqueConstraint(fields=["project", "number"], name="uq_rfi_number")]
        indexes = [models.Index(fields=["project", "deleted_at", "status"])]


class Response(models.Model):
    """An answer or a comment. Comments never change status and can't be approved."""

    PUBLIC, PRIVATE = "PUBLIC", "PRIVATE"

    id = IdField()
    rfi = models.ForeignKey(Rfi, on_delete=models.CASCADE, related_name="responses")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    body = models.TextField()
    is_comment = models.BooleanField(default=False)
    visibility = models.CharField(max_length=8, default=PUBLIC)  # PRIVATE: internal-only note
    documents = models.ManyToManyField(Item, blank=True, related_name="+", db_table="rfi_response_documents")
    mentions = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="+", db_table="rfi_mentions")
    created_at = models.DateTimeField(default=timezone.now)
    edited_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "rfi_responses"
        ordering = ["created_at"]


class Counter(models.Model):
    project = models.OneToOneField(Project, on_delete=models.CASCADE, primary_key=True, related_name="+")
    last = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "rfi_counters"


class ReminderSend(models.Model):
    """One reminder email per person per project per 24 hours."""

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    sent_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    sent_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "rfi_reminder_sends"


def live(qs):
    return qs.filter(deleted_at__isnull=True)




class Submission(models.Model):
    """A vendor or client saying they've finished answering one questionnaire in a
    project (legacy user_project_questionnaire_sets and _rfi_report_templates)."""

    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="questionnaire_submissions")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    source_set = models.ForeignKey("knowledge.QuestionnaireSet", on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    source_template = models.ForeignKey("review.Template", on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    submitted_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "questionnaire_submissions"
        constraints = [
            models.UniqueConstraint(fields=["project", "user", "source_set", "source_template"], name="uq_submission", nulls_distinct=False),
            models.CheckConstraint(condition=Q(source_set__isnull=False) | Q(source_template__isnull=False), name="submission_has_source"),
        ]
