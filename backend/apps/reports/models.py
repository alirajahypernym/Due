"""Report comments. A report is not stored: it is rendered on request from a
template and the answers, so it is always current."""

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import IdField
from apps.dataroom.models import Item
from apps.projects.models import Project
from apps.review.models import Template


class ReportComment(models.Model):
    """A comment on one section of a project's report: a template, rendered
    for one document (item set) or for the project (item NULL)."""

    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="report_comments")
    template = models.ForeignKey(Template, on_delete=models.CASCADE, related_name="+")
    item = models.ForeignKey(Item, on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    body = models.TextField()
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "report_comments"
        ordering = ["created_at"]
        indexes = [models.Index(fields=["project", "template", "item"])]
