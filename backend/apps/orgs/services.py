from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.core.exceptions import Conflict, DueError
from apps.core.mail import send_templated
from apps.core.text import unique_slug

from .models import SEATED_ROLES, Invitation, Membership, Organization, Role


def create_organization(*, user, name, use_cases=None) -> Organization:
    with transaction.atomic():
        org = Organization(name=name, slug=unique_slug(name), owner=user, created_by=user, use_cases=use_cases or [])
        org.start_trial()
        org.save()
        Membership.objects.create(organization=org, user=user, role=Role.OWNER)
    return org


def check_seat(org: Organization, role: str, extra: int = 1):
    if role in SEATED_ROLES and org.seats_used + extra > org.max_seats:
        raise DueError(
            f"All {org.max_seats} seats are in use. Add seats, or invite this person as a client.",
            code="seat_limit",
            status_code=409,
        )


def invite(*, org: Organization, inviter, email: str, role: str, name: str = "", team_ids=None, send=True) -> Invitation:
    email = email.strip().lower()
    if Membership.objects.filter(organization=org, user__email__iexact=email).exists():
        raise Conflict("This person is already a member.", code="already_member")
    if Invitation.objects.pending().filter(organization=org, email=email).exists():
        raise Conflict("This person already has an invitation waiting.", code="already_invited")
    check_seat(org, role)
    # Expired pending rows would block the unique index; close them first.
    Invitation.objects.filter(organization=org, email=email, status=Invitation.Status.PENDING).update(
        status=Invitation.Status.REVOKED
    )
    inv = Invitation.objects.create(
        organization=org,
        email=email,
        name=name,
        role=role,
        invited_by=inviter,
        expires_at=timezone.now() + settings.INVITATION_TTL,
        team_ids=list(team_ids or []),
    )
    if send:
        send_invitation_email(inv)
    return inv


def send_invitation_email(inv: Invitation):
    send_templated(
        to=inv.email,
        subject=f"{inv.invited_by.name} invited you to {inv.organization.name} on Due",
        heading=f"Join {inv.organization.name} on Due",
        body=f"{inv.invited_by.name} invited you to work with them in Due as {inv.get_role_display().lower()}.",
        action_label="Accept invitation",
        action_url=f"{settings.FRONTEND_URL}/invitations/{inv.id}",
        footnote="The invitation expires in 14 days. Sign in or create an account with this email address to accept it.",
    )


def accept(inv: Invitation, user) -> Membership:
    if not inv.is_open:
        raise DueError("This invitation is no longer open.", code="invitation_closed", status_code=403)
    if not user.is_verified or user.email.lower() != inv.email.lower():
        raise DueError(
            "This invitation was sent to a different email address.", code="invitation_email_mismatch", status_code=403
        )
    with transaction.atomic():
        org = Organization.objects.select_for_update().get(pk=inv.organization_id)
        membership, created = Membership.objects.get_or_create(organization=org, user=user, defaults={"role": inv.role})
        if inv.team_ids:
            from apps.projects.models import Team, TeamMember

            teams = Team.objects.filter(id__in=inv.team_ids, project__organization=org, deleted_at__isnull=True, project__deleted_at__isnull=True)
            for team in teams:
                TeamMember.objects.get_or_create(team=team, user=user)
        inv.status = Invitation.Status.ACCEPTED
        inv.responded_at = timezone.now()
        inv.save(update_fields=["status", "responded_at", "updated_at"])
    return membership


def remove_member(org: Organization, membership: Membership):
    """Removing someone from an organization also removes them from every
    project team in it (legacy kept their project access)."""
    from apps.projects.models import TeamMember

    if membership.role == Role.OWNER and org.memberships.filter(role=Role.OWNER).count() == 1:
        raise DueError("An organization needs at least one owner.", code="last_owner", status_code=409)
    with transaction.atomic():
        TeamMember.objects.filter(user=membership.user, team__project__organization=org).delete()
        membership.delete()
