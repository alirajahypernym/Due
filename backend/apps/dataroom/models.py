"""The data room: one tree of folders and files per project.

- An Item is a folder or a file. A file whose `object_key` is empty is a
  placeholder: an expected document (from an index import or created by
  hand) waiting for its upload.
- Deleting never removes rows: the items get a Deletion and can be restored.
- Access is granted to teams per item (ItemAccess) and inherited by
  everything below; reviewers are assigned per item (Assignment).
"""

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.models import IdField
from apps.projects.models import Project, Team


class DocumentType(models.Model):
    id = models.CharField(max_length=64, primary_key=True)
    name = models.CharField(max_length=128, unique=True)
    display_name = models.CharField(max_length=255)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "document_types"
        ordering = ["display_name"]

    def __str__(self):
        return self.display_name


class Deletion(models.Model):
    """One delete action: the roots that were deleted and everything inside."""

    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="dataroom_deletions")
    deleted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    restored_at = models.DateTimeField(null=True, blank=True)
    restored_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    root_ids = models.JSONField(default=list)

    class Meta:
        db_table = "dataroom_deletions"


class Item(models.Model):
    FOLDER = "folder"
    FILE = "file"
    KINDS = [(FOLDER, "Folder"), (FILE, "File")]

    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="dataroom_items")
    parent = models.ForeignKey("self", on_delete=models.CASCADE, null=True, blank=True, related_name="children")
    kind = models.CharField(max_length=8, choices=KINDS)
    name = models.CharField(max_length=255)
    imported_index = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(default=timezone.now)
    deletion = models.ForeignKey(Deletion, on_delete=models.SET_NULL, null=True, blank=True, related_name="items")
    deleted_at = models.DateTimeField(null=True, blank=True)

    # File-only columns (null for folders).
    document_type = models.ForeignKey(DocumentType, on_delete=models.PROTECT, null=True, blank=True)
    object_key = models.CharField(max_length=512, blank=True)
    size = models.BigIntegerField(null=True, blank=True)
    content_type = models.CharField(max_length=255, blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+", null=True, blank=True
    )
    uploaded_at = models.DateTimeField(null=True, blank=True)
    announced_at = models.DateTimeField(null=True, blank=True)
    # Document review progress (files only): TO_REVIEW until the first answer,
    # IN_PROGRESS while answers are given, REVIEWED once someone completes it.
    review_status = models.CharField(max_length=16, default="TO_REVIEW")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, related_name="+", null=True, blank=True
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "dataroom_items"
        indexes = [
            models.Index(fields=["project", "parent"], name="dataroom_items_tree"),
            models.Index(fields=["project", "deleted_at"], name="dataroom_items_live"),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(kind__in=["folder", "file"]), name="dataroom_item_kind"),
        ]

    def __str__(self):
        return self.name

    @property
    def is_folder(self):
        return self.kind == self.FOLDER

    @property
    def is_placeholder(self):
        return self.kind == self.FILE and not self.object_key


class ItemAccess(models.Model):
    """A team's actions on an item and everything below it."""

    VIEW, DOWNLOAD, UPLOAD, MANAGE = "view", "download", "upload", "manage"
    ACTIONS = [VIEW, DOWNLOAD, UPLOAD, MANAGE]

    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="access_entries")
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="dataroom_access")
    actions = models.JSONField(default=list)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "dataroom_item_access"
        constraints = [models.UniqueConstraint(fields=["item", "team"], name="uq_item_access")]


class Assignment(models.Model):
    """A file assigned to a person to review; they see it whatever their team allows."""

    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="assignments")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="dataroom_assignments")
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "dataroom_assignments"
        constraints = [models.UniqueConstraint(fields=["item", "user"], name="uq_assignment")]


class Upload(models.Model):
    """A presigned upload in flight. It becomes a file on complete."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    parent = models.ForeignKey(Item, on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    placeholder = models.ForeignKey(Item, on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    name = models.CharField(max_length=255)
    content_type = models.CharField(max_length=255)
    size = models.BigIntegerField()
    object_key = models.CharField(max_length=512)
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    completed_at = models.DateTimeField(null=True, blank=True)
    item = models.ForeignKey(Item, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")

    class Meta:
        db_table = "dataroom_uploads"


class Activity(models.Model):
    UPLOADED, VIEWED, DOWNLOADED, DELETED, RESTORED = "uploaded", "viewed", "downloaded", "deleted", "restored"
    ACTIONS = [(a, a.title()) for a in (UPLOADED, VIEWED, DOWNLOADED, DELETED, RESTORED)]

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="dataroom_activity")
    action = models.CharField(max_length=16, choices=ACTIONS)
    item = models.ForeignKey(Item, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    item_kind = models.CharField(max_length=8)
    item_name = models.CharField(max_length=255)
    folder_path = models.CharField(max_length=2048, blank=True)
    count = models.PositiveIntegerField(default=1)
    duration_seconds = models.PositiveIntegerField(null=True, blank=True)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    actor_name = models.CharField(max_length=255)
    actor_email = models.EmailField()
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "dataroom_activity"
        ordering = ["-created_at", "-id"]


class ZipJob(models.Model):
    QUEUED, PROCESSING, READY, FAILED = "queued", "processing", "ready", "failed"
    STATUSES = [(s, s.title()) for s in (QUEUED, PROCESSING, READY, FAILED)]

    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    status = models.CharField(max_length=16, choices=STATUSES, default=QUEUED)
    entries = models.JSONField(default=list)  # [{"path": "...", "key": "...", "size": n}]
    file_count = models.PositiveIntegerField(default=0)
    total_size = models.BigIntegerField(default=0)
    parts = models.JSONField(default=list)  # [{"number": 1, "key": "...", "size": n}]
    failure = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "dataroom_zip_jobs"
        constraints = [
            models.UniqueConstraint(
                fields=["project", "user"],
                condition=Q(status__in=["queued", "processing"]),
                name="uq_zip_job_active",
            )
        ]
