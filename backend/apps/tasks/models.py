"""Project tasks: numbered per project, on a four-column board.

TODO → IN_PROGRESS → IN_REVIEW ("ready for review") → DONE. Only the
task's creator or someone who manages every task can move it to DONE
(approve) or back out of it (reopen). Archiving hides a task; it can be
restored and its number is never reused."""

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import IdField


class TaskStatus(models.TextChoices):
    TODO = "TODO", "To do"
    IN_PROGRESS = "IN_PROGRESS", "In progress"
    IN_REVIEW = "IN_REVIEW", "Ready for review"
    DONE = "DONE", "Done"


class TaskPriority(models.TextChoices):
    LOW = "LOW", "Low"
    MEDIUM = "MEDIUM", "Medium"
    HIGH = "HIGH", "High"
    URGENT = "URGENT", "Urgent"


class Task(models.Model):
    id = IdField()
    project = models.ForeignKey("projects.Project", on_delete=models.CASCADE, related_name="tasks")
    number = models.PositiveIntegerField()
    title = models.CharField(max_length=300)
    description = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=16, choices=TaskStatus.choices, default=TaskStatus.TODO)
    priority = models.CharField(max_length=8, choices=TaskPriority.choices, default=TaskPriority.MEDIUM)
    due_date = models.DateField(null=True, blank=True)
    position = models.FloatField(default=0)  # order inside its board column
    assignees = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="assigned_tasks", db_table="task_assignees")
    followers = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="followed_tasks", db_table="task_followers")
    documents = models.ManyToManyField("dataroom.Item", blank=True, related_name="tasks", db_table="task_documents")
    risks = models.ManyToManyField("review.Risk", blank=True, related_name="tasks", db_table="task_risks")
    rfis = models.ManyToManyField("rfi.Rfi", blank=True, related_name="tasks", db_table="task_rfis")
    approved_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    archived_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "tasks"
        ordering = ["position", "number"]
        constraints = [models.UniqueConstraint(fields=["project", "number"], name="uq_task_number")]
        indexes = [models.Index(fields=["project", "archived_at", "status"])]


class TaskComment(models.Model):
    id = IdField()
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    body = models.TextField()
    mentions = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="+", db_table="task_mentions")
    created_at = models.DateTimeField(default=timezone.now)
    edited_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "task_comments"
        ordering = ["created_at"]


class TaskEvent(models.Model):
    """The task's history: created, status moves, assignment changes."""

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="events")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+")
    kind = models.CharField(max_length=24)
    data = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "task_events"
        ordering = ["created_at"]


class TaskCounter(models.Model):
    project = models.OneToOneField("projects.Project", on_delete=models.CASCADE, primary_key=True, related_name="+")
    last = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "task_counters"
