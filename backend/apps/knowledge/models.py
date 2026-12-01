"""Knowledge management: an organization's reusable material.

A document set is a versioned folder of files kept once and copied into any
project's data room (server-side, no re-upload). A questionnaire set is a
versioned list of questions that becomes a project's requests."""

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import IdField


class Kit(models.Model):
    id = IdField()
    organization = models.ForeignKey("orgs.Organization", on_delete=models.CASCADE, related_name="+")
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    review_date = models.DateField(null=True, blank=True)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        abstract = True
        ordering = ["name"]


class DocumentSet(Kit):
    owners = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="+", db_table="document_set_owners")

    class Meta(Kit.Meta):
        db_table = "document_sets"


class DocumentSetFile(models.Model):
    """One version of one file. Uploading a file with a live file's name
    supersedes it (`replaced_at`) and bumps the set's version."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    set = models.ForeignKey(DocumentSet, on_delete=models.CASCADE, related_name="files")
    name = models.CharField(max_length=255)
    object_key = models.CharField(max_length=512)
    size = models.BigIntegerField()
    content_type = models.CharField(max_length=255)
    version = models.PositiveIntegerField(default=1)  # the set version it arrived in
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    completed_at = models.DateTimeField(null=True, blank=True)
    replaced_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "document_set_files"
        ordering = ["name"]


class DocumentSetLink(models.Model):
    set = models.ForeignKey(DocumentSet, on_delete=models.CASCADE, related_name="links")
    project = models.ForeignKey("projects.Project", on_delete=models.CASCADE, related_name="+")
    folder = models.ForeignKey("dataroom.Item", on_delete=models.SET_NULL, null=True, related_name="+")
    version = models.PositiveIntegerField()
    attached_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    attached_at = models.DateTimeField(default=timezone.now)
    detached_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "document_set_links"
        constraints = [models.UniqueConstraint(fields=["set", "project"], condition=models.Q(detached_at__isnull=True), name="uq_live_document_set_link")]


class QuestionnaireSet(Kit):
    owners = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="+", db_table="questionnaire_set_owners")
    questions = models.JSONField(default=list, blank=True)  # [{question, details, category, priority}]
    source_name = models.CharField(max_length=255, blank=True)
    source_key = models.CharField(max_length=512, blank=True)  # the spreadsheet a migrated set came from

    class Meta(Kit.Meta):
        db_table = "questionnaire_sets"


class QuestionnaireSetLink(models.Model):
    set = models.ForeignKey(QuestionnaireSet, on_delete=models.CASCADE, related_name="links")
    project = models.ForeignKey("projects.Project", on_delete=models.CASCADE, related_name="+")
    vendor = models.ForeignKey("rfi.Vendor", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    version = models.PositiveIntegerField()
    created = models.PositiveIntegerField()
    attached_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    attached_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "questionnaire_set_links"
        ordering = ["-attached_at"]
