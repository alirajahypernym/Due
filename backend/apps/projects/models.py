"""Projects and the teams that work in them.

Access inside a project is granted to teams, not individuals (the v3
design). Each team carries switches (`flags`) and a deal `side`, which keeps
the legacy sell-side / buy-side separation for RFI answers and data room
visibility. Every project has exactly one Managers team that can't be
deleted or renamed."""

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.core.models import IdField, SoftDeleteModel, TimestampedModel
from apps.orgs.models import Organization


class ProjectKind(models.TextChoices):
    BLANK = "BLANK", "Blank"
    MERGERS_ACQUISITIONS = "MA", "Mergers & Acquisitions"
    DOCUMENT_SHARING = "DOCUMENT_SHARING", "Document sharing"
    SELF_ASSESSMENT = "SELF_ASSESSMENT", "Self assessment"
    SEND_QUESTIONNAIRE = "SEND_QUESTIONNAIRE", "Send questionnaires"
    ANSWER_QUESTIONS = "ANSWER_QUESTIONS", "Answer questions"
    TENDER = "TENDER", "Tender"


class TransactionType(models.TextChoices):
    ASSET_SALE = "ASSET_SALE", "Asset sale"
    SHARE_SALE = "SHARE_SALE", "Share sale"
    IPO = "IPO", "Initial public offering (IPO)"
    SUPPLY_CHAIN = "SUPPLY_CHAIN_DUE_DILIGENCE", "Supply chain due diligence"
    TENDER = "TENDER", "Tender"
    QUESTIONNAIRE = "QUESTIONNAIRE", "Questionnaire"
    SELF_ASSESSMENT = "SELF_ASSESSMENT", "Self assessment"
    OTHER = "OTHER", "Other"


class Project(TimestampedModel, SoftDeleteModel):
    id = IdField()
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="projects")
    name = models.CharField(max_length=255)
    slug = models.SlugField(max_length=255, unique=True)
    kind = models.CharField(max_length=32, choices=ProjectKind.choices, default=ProjectKind.BLANK)
    transaction_type = models.CharField(max_length=40, choices=TransactionType.choices, default=TransactionType.OTHER)
    industry = models.CharField(max_length=255, blank=True)
    sector = models.CharField(max_length=255, blank=True)
    client_role = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    cover_image_key = models.CharField(max_length=512, blank=True)
    target_date = models.DateField(null=True, blank=True)
    review_date = models.DateField(null=True, blank=True)  # when the project's material is next due for review
    # Self assessments: what's assessed and against which laws ([{"name", "display_name"}]).
    assessment_type = models.CharField(max_length=40, blank=True)
    applicable_laws = models.JSONField(default=list, blank=True)
    archived_at = models.DateTimeField(null=True, blank=True)
    ai_assistant_enabled = models.BooleanField(default=True)
    show_index_to_clients = models.BooleanField(default=True)
    creator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")

    class Meta:
        db_table = "projects"
        indexes = [models.Index(fields=["organization", "deleted_at"])]

    def __str__(self):
        return self.name

    @property
    def is_archived(self) -> bool:
        return self.archived_at is not None


class Flag(models.TextChoices):
    MANAGE_ALL_TEAMS = "manageAllTeams", "Manage every team"
    VIEW_ALL_ITEMS = "viewAllItems", "View every data room item"
    DOWNLOAD_ALL_ITEMS = "downloadAllItems", "Download every data room item"
    UPLOAD_ALL_ITEMS = "uploadAllItems", "Upload anywhere in the data room"
    MANAGE_ALL_ITEMS = "manageAllItems", "Manage the data room"
    CREATE_RFIS = "createRFIs", "Create RFIs"
    VIEW_ALL_RFIS = "viewAllRFIs", "View every RFI"
    MANAGE_ALL_RFIS = "manageAllRFIs", "Manage every RFI"
    VIEW_ALL_TASKS = "viewAllTasks", "View every task"
    MANAGE_ALL_TASKS = "manageAllTasks", "Manage every task"


ALL_FLAGS = [f.value for f in Flag]

# Each switch implies the switches it can't work without.
FLAG_IMPLIES = {
    Flag.DOWNLOAD_ALL_ITEMS: [Flag.VIEW_ALL_ITEMS],
    Flag.MANAGE_ALL_ITEMS: [Flag.VIEW_ALL_ITEMS, Flag.DOWNLOAD_ALL_ITEMS, Flag.UPLOAD_ALL_ITEMS],
    Flag.MANAGE_ALL_RFIS: [Flag.VIEW_ALL_RFIS],
    Flag.MANAGE_ALL_TASKS: [Flag.VIEW_ALL_TASKS],
}


def normalize_flags(flags) -> list[str]:
    out = set(flags)
    changed = True
    while changed:
        changed = False
        for flag in list(out):
            for implied in FLAG_IMPLIES.get(flag, []):
                if implied not in out:
                    out.add(implied)
                    changed = True
    return [f for f in ALL_FLAGS if f in out]


class Side(models.TextChoices):
    SELL = "SELL", "Sell-side"
    BUY = "BUY", "Buy-side"
    NEUTRAL = "NEUTRAL", "Neutral"


class Team(TimestampedModel, SoftDeleteModel):
    MANAGERS_NAME = "Managers"

    id = IdField()
    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="teams")
    name = models.CharField(max_length=120)
    side = models.CharField(max_length=8, choices=Side.choices, default=Side.NEUTRAL)
    is_managers = models.BooleanField(default=False)
    flags = models.JSONField(default=list, blank=True)

    class Meta:
        db_table = "project_teams"
        constraints = [
            models.UniqueConstraint(
                fields=["project"], condition=models.Q(is_managers=True), name="uq_one_managers_team"
            ),
        ]

    def __str__(self):
        return f"{self.project_id}/{self.name}"

    def has_flag(self, flag: str) -> bool:
        return self.is_managers or flag in self.flags


class TeamMember(models.Model):
    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="team_memberships")
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "project_team_members"
        constraints = [models.UniqueConstraint(fields=["team", "user"], name="uq_team_member")]


class TeamAccess(models.Model):
    """Team A may view or manage the people of team B."""

    class Action(models.TextChoices):
        VIEW = "view"
        MANAGE = "manage"

    team = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="access_rules")
    target = models.ForeignKey(Team, on_delete=models.CASCADE, related_name="+")
    action = models.CharField(max_length=8, choices=Action.choices)

    class Meta:
        db_table = "project_team_access"
        constraints = [models.UniqueConstraint(fields=["team", "target"], name="uq_team_access")]


class ProjectVisit(models.Model):
    """When each person last opened a project (drives "recent")."""

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="visits")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    visited_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "project_visits"
        constraints = [models.UniqueConstraint(fields=["project", "user"], name="uq_project_visit")]
