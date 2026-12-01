from django.db import transaction

from apps.core.text import unique_slug

from .models import ALL_FLAGS, Project, ProjectKind, Side, Team, TeamMember, TransactionType

KIND_DEFAULT_TRANSACTION = {
    ProjectKind.MERGERS_ACQUISITIONS: TransactionType.SHARE_SALE,
    ProjectKind.SEND_QUESTIONNAIRE: TransactionType.SUPPLY_CHAIN,
    ProjectKind.ANSWER_QUESTIONS: TransactionType.QUESTIONNAIRE,
    ProjectKind.SELF_ASSESSMENT: TransactionType.QUESTIONNAIRE,
    ProjectKind.TENDER: TransactionType.TENDER,
}

# Starter teams per project kind, so access works the moment people join.
KIND_TEAMS = {
    ProjectKind.MERGERS_ACQUISITIONS: [
        ("Sell-side", Side.SELL, ["uploadAllItems", "viewAllItems", "downloadAllItems", "viewAllRFIs"]),
        ("Buy-side", Side.BUY, ["viewAllItems", "createRFIs"]),
    ],
    ProjectKind.DOCUMENT_SHARING: [("Recipients", Side.BUY, ["viewAllItems", "downloadAllItems"])],
    ProjectKind.SEND_QUESTIONNAIRE: [("Suppliers", Side.SELL, [])],
    ProjectKind.ANSWER_QUESTIONS: [("Requesters", Side.BUY, ["createRFIs"])],
}


def create_project(*, organization, creator, name, kind, transaction_type=None, description="", target_date=None):
    with transaction.atomic():
        project = Project.objects.create(
            organization=organization,
            creator=creator,
            name=name,
            slug=unique_slug(name),
            kind=kind,
            transaction_type=transaction_type or KIND_DEFAULT_TRANSACTION.get(kind, TransactionType.OTHER),
            description=description,
            target_date=target_date,
        )
        managers = Team.objects.create(project=project, name=Team.MANAGERS_NAME, is_managers=True, flags=ALL_FLAGS)
        TeamMember.objects.create(team=managers, user=creator)
        for team_name, side, flags in KIND_TEAMS.get(kind, []):
            Team.objects.create(project=project, name=team_name, side=side, flags=flags)
    return project


def project_managers(project) -> set[str]:
    """Ids of everyone who manages a project: organization owners and admins,
    and the members of its managers team."""
    from apps.orgs.models import MANAGER_ROLES, Membership

    org = set(Membership.objects.filter(organization_id=project.organization_id, role__in=MANAGER_ROLES).values_list("user_id", flat=True))
    team = set(TeamMember.objects.filter(team__project=project, team__is_managers=True, team__deleted_at__isnull=True).values_list("user_id", flat=True))
    return org | team
