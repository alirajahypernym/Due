"""The review engine: the question bank, templates (review checklists,
questionnaires, RFI lists and report layouts share one page format), the
answers given (form values), key-issue rules, and each project's risk
register.

System rows (`system=True`, organization NULL) come from Due's library and
are read-only to customers; organizations add their own beside them."""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.core.models import IdField
from apps.dataroom.models import DocumentType, Item
from apps.orgs.models import Organization
from apps.projects.models import Project


class Scope(models.TextChoices):
    DOCUMENT_REVIEW = "DOCUMENT_REVIEW", "Document review"
    PROJECT_DETAILS = "PROJECT_DETAILS", "Project details"
    DEFINED_TERM = "DEFINED_TERM", "Defined term"


class QuestionType(models.TextChoices):
    BOOL = "BOOL", "Yes/No"
    SHORT_TEXT = "SHORT_TEXT", "Short text"
    LONG_TEXT = "LONG_TEXT", "Long text"
    NUMBER = "NUMBER", "Number"
    CURRENCY = "CURRENCY", "Currency"
    DATE = "DATE", "Date"
    ADDRESS = "ADDRESS", "Address"
    SINGLE_CHOICE = "SINGLE_CHOICE", "Single choice"
    MULTI_CHOICES = "MULTI_CHOICES", "Multiple choice"
    ENTITY = "ENTITY", "Entity"
    DOCUMENT = "DOCUMENT", "Document"
    FILE = "FILE", "File"
    COLLECTION = "COLLECTION", "Collection"


class Library(models.Model):
    """Shared columns of library rows."""

    system = models.BooleanField(default=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        abstract = True

    @classmethod
    def visible_to(cls, org_id):
        return cls.objects.filter(Q(system=True) | Q(organization_id=org_id), deleted_at__isnull=True)


class Question(Library):
    id = IdField(max_length=40)
    type = models.CharField(max_length=20, choices=QuestionType.choices)
    scope = models.CharField(max_length=20, choices=Scope.choices, default=Scope.DOCUMENT_REVIEW)
    text = models.TextField()
    description = models.TextField(blank=True)

    class Meta:
        db_table = "questions"
        indexes = [models.Index(fields=["scope", "deleted_at"])]

    def __str__(self):
        return self.text[:80]


class Choice(models.Model):
    id = IdField(max_length=40)
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="choices")
    name = models.CharField(max_length=1024)
    description = models.TextField(blank=True)
    order = models.IntegerField(default=0)
    other = models.BooleanField(default=False)

    class Meta:
        db_table = "question_choices"
        ordering = ["order", "name"]


class CollectionItem(models.Model):
    """A question asked once per row of a collection (a repeating group)."""

    collection = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="items")
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="+")
    order = models.IntegerField(default=0)

    class Meta:
        db_table = "collection_items"
        ordering = ["order", "id"]
        constraints = [models.UniqueConstraint(fields=["collection", "question"], name="uq_collection_item")]


class ReportChapter(models.Model):
    id = models.CharField(max_length=64, primary_key=True)
    name = models.CharField(max_length=255)
    order = models.IntegerField(default=0)

    class Meta:
        db_table = "report_chapters"
        ordering = ["order"]


class TemplateKind(models.TextChoices):
    REVIEW = "REVIEW", "Review summary"
    QUESTIONNAIRE = "QUESTIONNAIRE", "Questionnaire"
    RFI_LIST = "RFI_LIST", "RFI list"
    DOCUMENT = "DOCUMENT", "Document"
    REPORT = "REPORT", "Report"


class Template(Library):
    id = IdField(max_length=40)
    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=255, unique=True)
    kind = models.CharField(max_length=16, choices=TemplateKind.choices, default=TemplateKind.REVIEW)
    pages = models.JSONField(default=list)
    theme = models.JSONField(null=True, blank=True)
    version = models.IntegerField(default=2)
    priority = models.IntegerField(default=0)
    clone_source = models.ForeignKey("self", on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    document_types = models.ManyToManyField(DocumentType, blank=True, related_name="templates", db_table="template_document_types")
    chapters = models.ManyToManyField(ReportChapter, blank=True, related_name="templates", db_table="template_report_chapters")

    class Meta:
        db_table = "templates"

    def __str__(self):
        return self.name


class ProjectTemplate(models.Model):
    """The templates a project reviews against (legacy project_templates)."""

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="template_links")
    template = models.ForeignKey(Template, on_delete=models.CASCADE, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "project_templates"
        constraints = [models.UniqueConstraint(fields=["project", "template"], name="uq_project_template")]


class FormValue(models.Model):
    """One answer: to a project question (item NULL) or a document review
    question (item set), optionally inside a collection row."""

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="form_values")
    item = models.ForeignKey(Item, on_delete=models.CASCADE, null=True, blank=True, related_name="form_values")
    row = models.CharField(max_length=40, blank=True, default="")
    question = models.ForeignKey(Question, on_delete=models.PROTECT, related_name="+")
    value = models.JSONField(null=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "form_values"
        constraints = [
            models.UniqueConstraint(fields=["project", "item", "row", "question"], name="uq_form_value",
                                    nulls_distinct=False),
        ]


class RiskRating(models.TextChoices):
    LOW = "LOW", "Low"
    MEDIUM = "MEDIUM", "Medium"
    HIGH = "HIGH", "High"


class KeyIssue(Library):
    """A rule-backed risk template: when every condition holds for a
    document's answers, the risk is suggested for the register."""

    id = IdField(max_length=40)
    title = models.CharField(max_length=512)
    content = models.TextField(blank=True)
    recommendation_title = models.CharField(max_length=512, blank=True)
    recommendation = models.TextField(blank=True)
    risk_rating = models.CharField(max_length=8, choices=RiskRating.choices, default=RiskRating.LOW)
    conditions = models.JSONField(default=list)  # [{"question_id", "answer", "answer_is_ref"}], all must hold
    document_types = models.ManyToManyField(DocumentType, blank=True, related_name="key_issues", db_table="key_issue_document_types")

    class Meta:
        db_table = "key_issues"

    def __str__(self):
        return self.title


class RiskStatus(models.TextChoices):
    OPEN = "OPEN", "Open"
    IN_PROGRESS = "IN_PROGRESS", "In progress"
    CLOSED = "CLOSED", "Closed"


class RiskCategory(models.TextChoices):
    STRATEGIC = "STRATEGIC", "Strategic"
    OPERATIONAL = "OPERATIONAL", "Operational"
    FINANCIAL = "FINANCIAL", "Financial"
    COMPLIANCE = "COMPLIANCE", "Compliance"
    INFORMATION_SECURITY = "INFORMATION_SECURITY", "Information security"
    OTHER = "OTHER", "Other"


class Risk(models.Model):
    """One entry of a project's risk register (legacy project_key_issues)."""

    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="risks")
    reference = models.PositiveIntegerField()
    key_issue = models.ForeignKey(KeyIssue, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    scope = models.CharField(max_length=10, default="PROJECT")  # PROJECT or DOCUMENT
    status = models.CharField(max_length=16, choices=RiskStatus.choices, default=RiskStatus.OPEN)
    event = models.TextField(blank=True)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=24, choices=RiskCategory.choices, blank=True)
    causes = models.TextField(blank=True)
    controls = models.TextField(blank=True)
    consequences = models.TextField(blank=True)
    risk_level = models.CharField(max_length=8, choices=RiskRating.choices, default=RiskRating.LOW)
    residual_risk = models.TextField(blank=True)
    max_possible_loss_currency = models.CharField(max_length=3, blank=True)
    max_possible_loss = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    max_probable_loss_currency = models.CharField(max_length=3, blank=True)
    max_probable_loss = models.DecimalField(max_digits=18, decimal_places=2, null=True, blank=True)
    tolerance = models.TextField(blank=True)
    key_risk_indicators = models.TextField(blank=True)
    actions = models.TextField(blank=True)
    critical_success_factors = models.TextField(blank=True)
    review_date = models.DateField(null=True, blank=True)
    insurance_types = models.JSONField(default=list, blank=True)
    recommendation_title = models.CharField(max_length=512, blank=True)
    recommendation = models.TextField(blank=True)
    owners = models.ManyToManyField(settings.AUTH_USER_MODEL, blank=True, related_name="owned_risks", db_table="risk_owners")
    documents = models.ManyToManyField(Item, blank=True, related_name="risks", db_table="risk_documents")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "risks"
        ordering = ["reference"]
        constraints = [models.UniqueConstraint(fields=["project", "reference"], name="uq_risk_reference")]


class RiskCounter(models.Model):
    """The next reference per project. References are never reused, even
    after a delete, so a number quoted in an email always means one risk."""

    project = models.OneToOneField(Project, on_delete=models.CASCADE, primary_key=True, related_name="+")
    last = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "risk_counters"


class RiskComment(models.Model):
    risk = models.ForeignKey(Risk, on_delete=models.CASCADE, related_name="comments")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    body = models.TextField()
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "risk_comments"
        ordering = ["created_at"]


class RejectedSuggestion(models.Model):
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="+")
    key_issue = models.ForeignKey(KeyIssue, on_delete=models.CASCADE, related_name="+")
    item = models.ForeignKey(Item, on_delete=models.CASCADE, null=True, blank=True, related_name="+")
    rejected_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "rejected_suggestions"
        constraints = [
            models.UniqueConstraint(fields=["project", "key_issue", "item"], name="uq_rejected_suggestion", nulls_distinct=False)
        ]


class Entity(models.Model):
    """A party to a project's deal: a person or an organization (legacy entities).
    Answers to ENTITY questions hold a list of entity ids."""

    class Kind(models.TextChoices):
        PERSON = "PERSON", "Person"
        ORGANIZATION = "ORGANIZATION", "Organization"

    class ActingRole(models.TextChoices):
        ACTING_ALONE = "ACTING_ALONE", "Acting alone"
        ACTING_AS_TRUSTEE = "ACTING_AS_TRUSTEE", "Acting as trustee"

    class Region(models.TextChoices):
        US = "US", "United States"
        UK = "UK", "United Kingdom"
        AU = "AU", "Australia"
        OTHER = "OTHER", "Other"

    id = IdField(max_length=40)
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="entities")
    name = models.CharField("Full legal name", max_length=255)
    title = models.CharField(max_length=255, blank=True)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    acting_role = models.CharField(max_length=24, choices=ActingRole.choices, blank=True)
    reg_address = models.CharField("Registered address", max_length=512, blank=True)
    region = models.CharField(max_length=8, choices=Region.choices, default=Region.OTHER)
    company_number = models.CharField(max_length=255, blank=True)
    abn = models.CharField("ABN", max_length=255, blank=True)
    arbn = models.CharField("ARBN", max_length=255, blank=True)
    trust_name = models.CharField(max_length=255, blank=True)
    trust_abn = models.CharField("Trust ABN", max_length=255, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "project_entities"
        ordering = ["name"]

    def __str__(self):
        return self.name
