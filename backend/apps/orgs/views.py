from django.db import transaction
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record as audit
from apps.core.exceptions import DueError

from . import services
from .middleware import SESSION_KEY, get_membership
from .models import SEATED_ROLES, Invitation, Membership, Role
from .permissions import HasOrganization, IsOrgManager
from .serializers import (
    InvitationSerializer,
    InviteSerializer,
    MemberSerializer,
    OnboardSerializer,
    OrganizationSerializer,
    RoleSerializer,
    SwitchSerializer,
)


class OrganizationsView(APIView):
    """GET: the caller's organizations. POST: create one (onboarding)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        memberships = Membership.objects.select_related("organization").filter(
            user=request.user, organization__deleted_at__isnull=True
        )
        data = [
            OrganizationSerializer(m.organization, context={"membership": m}).data
            for m in memberships.order_by("organization__name")
        ]
        return Response(data)

    def post(self, request):
        data = OnboardSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if not request.user.is_verified:
            raise DueError("Confirm your email first.", code="email_unverified", status_code=403)
        org = services.create_organization(
            user=request.user, name=data.validated_data["name"], use_cases=data.validated_data["use_cases"]
        )
        request.session[SESSION_KEY] = org.id
        skipped = []
        for invite in data.validated_data["invites"]:
            try:
                services.invite(org=org, inviter=request.user, **invite)
            except DueError as exc:
                skipped.append({"email": invite["email"], "reason": str(exc.detail)})
        membership = Membership.objects.get(organization=org, user=request.user)
        return Response(
            {"organization": OrganizationSerializer(org, context={"membership": membership}).data, "skipped": skipped},
            status=201,
        )


class ActiveOrganizationView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        return Response(OrganizationSerializer(request.organization, context={"membership": request.membership}).data)

    def put(self, request):
        data = SwitchSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        m = Membership.objects.filter(
            user=request.user, organization_id=data.validated_data["organization_id"], organization__deleted_at__isnull=True
        ).first()
        if not m:
            raise Http404
        request.session[SESSION_KEY] = m.organization_id
        return Response(OrganizationSerializer(m.organization, context={"membership": m}).data)

    def patch(self, request):
        if not request.membership.is_manager:
            raise DueError("Only owners and admins can change organization settings.", code="forbidden", status_code=403)
        ser = OrganizationSerializer(
            request.organization, data=request.data, partial=True, context={"membership": request.membership}
        )
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)


class MembersView(APIView):
    permission_classes = [HasOrganization]

    def get(self, request):
        from apps.dataroom.room import EXTERNAL_ROLES

        qs = request.organization.memberships.select_related("user").order_by("user__name")
        # Clients and vendors are kept apart: a bidder sees the organization's own people
        # and themselves, never the other clients or vendors (who they are is confidential).
        if request.membership.role in EXTERNAL_ROLES:
            qs = qs.exclude(role__in=EXTERNAL_ROLES).union(qs.filter(user_id=request.user.id)).order_by("user__name")
        return Response(
            {
                "members": MemberSerializer(qs, many=True).data,
                "seats": {"used": request.organization.seats_used, "max": request.organization.max_seats},
            }
        )


class MemberView(APIView):
    permission_classes = [IsOrgManager]

    def _get(self, request, user_id):
        return get_object_or_404(Membership.objects.select_related("user"), organization=request.organization, user_id=user_id)

    def put(self, request, user_id):
        """Change a member's role."""
        m = self._get(request, user_id)
        data = RoleSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        role = data.validated_data["role"]
        org = request.organization
        if role == Role.OWNER and request.membership.role != Role.OWNER:
            raise DueError("Only an owner can make someone an owner.", code="forbidden", status_code=403)
        if m.role == Role.OWNER and role != Role.OWNER and org.memberships.filter(role=Role.OWNER).count() == 1:
            raise DueError("An organization needs at least one owner.", code="last_owner", status_code=409)
        if role in SEATED_ROLES and m.role not in SEATED_ROLES:
            services.check_seat(org, role)
        old = m.role
        m.role = role
        m.save(update_fields=["role", "updated_at"])
        audit(request, "org.member_role_changed", target=("user", m.user_id), data={"from": old, "to": role, "email": m.user.email})
        return Response(MemberSerializer(m).data)

    def delete(self, request, user_id):
        m = self._get(request, user_id)
        services.remove_member(request.organization, m)
        audit(request, "org.member_removed", target=("user", m.user_id), data={"role": m.role, "email": m.user.email})
        return Response(status=204)


class InvitationsView(APIView):
    permission_classes = [IsOrgManager]

    def get(self, request):
        qs = request.organization.invitations.pending().select_related("invited_by", "organization")
        return Response(InvitationSerializer(qs.order_by("-created_at"), many=True).data)

    def post(self, request):
        rows = request.data.get("invites")
        if isinstance(rows, list):
            return self.post_many(request, rows)
        data = InviteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        inv = services.invite(org=request.organization, inviter=request.user, **data.validated_data)
        audit(request, "org.member_invited", target=("invitation", inv.id), data={"email": inv.email, "role": inv.role})
        return Response(InvitationSerializer(inv).data, status=201)

    def post_many(self, request, rows):
        """Up to 100 people at once (legacy BulkInviteUsers): all or nothing, with the
        seats checked for the whole list."""
        if not rows or len(rows) > 100:
            raise DueError("Invite between 1 and 100 people at a time.", code="invalid_invites", status_code=422)
        clean = []
        for i, row in enumerate(rows, start=1):
            ser = InviteSerializer(data=row)
            if not ser.is_valid():
                field, msg = next(iter(ser.errors.items()))
                raise DueError(f"Person {i}: {field}: {msg[0]}", code="invalid_invites", status_code=422)
            clean.append(ser.validated_data)
        emails = [c["email"] for c in clean]
        if len(set(emails)) != len(emails):
            raise DueError("The same email is in the list twice.", code="invalid_invites", status_code=422)
        seated = sum(c["role"] in SEATED_ROLES for c in clean)
        if seated:
            services.check_seat(request.organization, "MEMBER", extra=seated)
        out = []
        with transaction.atomic():
            for c in clean:
                inv = services.invite(org=request.organization, inviter=request.user, send=False, **c)
                audit(request, "org.member_invited", target=("invitation", inv.id), data={"email": inv.email, "role": inv.role})
                out.append(inv)
            for inv in out:
                transaction.on_commit(lambda inv=inv: services.send_invitation_email(inv))
        return Response(InvitationSerializer(out, many=True).data, status=201)


class InvitationActionView(APIView):
    permission_classes = [IsOrgManager]

    def post(self, request, pk, action):
        inv = get_object_or_404(Invitation, pk=pk, organization=request.organization)
        if not inv.is_open:
            raise DueError("This invitation is no longer open.", code="invitation_closed", status_code=409)
        if action == "resend":
            services.send_invitation_email(inv)
        elif action == "revoke":
            inv.status = Invitation.Status.REVOKED
            inv.save(update_fields=["status", "updated_at"])
        else:
            raise Http404
        return Response(InvitationSerializer(inv).data)


class ReceivedInvitationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = Invitation.objects.pending().filter(email__iexact=request.user.email).select_related("invited_by", "organization")
        return Response(InvitationSerializer(qs, many=True).data)


class ReceivedInvitationView(APIView):
    """An invitation addressed to the caller. Anyone else gets 404."""

    permission_classes = [IsAuthenticated]

    def _get(self, request, pk):
        inv = Invitation.objects.select_related("invited_by", "organization").filter(pk=pk).first()
        if not inv or inv.email.lower() != request.user.email.lower():
            raise Http404
        return inv

    def get(self, request, pk):
        return Response(InvitationSerializer(self._get(request, pk)).data)

    def post(self, request, pk, action):
        inv = self._get(request, pk)
        if action == "accept":
            with transaction.atomic():
                m = services.accept(inv, request.user)
            request.session[SESSION_KEY] = m.organization_id
            return Response(OrganizationSerializer(m.organization, context={"membership": m}).data)
        if action == "decline":
            if inv.is_open:
                inv.status = Invitation.Status.DECLINED
                inv.save(update_fields=["status", "updated_at"])
            return Response(InvitationSerializer(inv).data)
        raise Http404


class LogoView(APIView):
    """Owners and admins upload the organization's logo: POST for an upload link,
    PUT {key} once it's uploaded, DELETE to go back to the initials."""

    permission_classes = [IsOrgManager]

    def prefix(self, request):
        return f"{request.organization.id}/branding"

    def _org(self, request):
        return Response(OrganizationSerializer(request.organization, context={"membership": request.membership}).data)

    def post(self, request):
        from apps.core.images import start

        return Response(start(self.prefix(request), request.data), status=201)

    def put(self, request):
        from apps.core.images import finish

        org = request.organization
        org.logo_key = finish(self.prefix(request), request.data.get("key"))
        org.save(update_fields=["logo_key", "updated_at"])
        audit(request, "org.logo_changed", target=("organization", org.id))
        return self._org(request)

    def delete(self, request):
        org = request.organization
        org.logo_key = ""
        org.save(update_fields=["logo_key", "updated_at"])
        audit(request, "org.logo_removed", target=("organization", org.id))
        return self._org(request)
