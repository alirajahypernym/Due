"""Supply chains: the suppliers behind a vendor, and the suppliers behind those.

Routes under /api/v1/vendors/{vendor}/suppliers. Ported from the legacy
Vendors.*Supplier RPCs, with these fixes:

- a supplier is checked to belong to the caller's organization and the chain
  in the address (legacy deleted by id with only an org-member check);
- a parent must sit in the same chain, and a move that would make a loop is
  refused on update as well as on create;
- deleting a supplier keeps the suppliers below it, moving them up one level
  (legacy failed on the foreign key instead);
- sending a questionnaire invites suppliers who aren't in Due yet, and each
  supplier sees only the requests sent to them.
"""

from __future__ import annotations

import datetime

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response as R
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.core.exceptions import DueError
from apps.dataroom.room import Room
from apps.orgs.models import Invitation, Membership, Role
from apps.orgs.permissions import IsOrgInternal
from apps.orgs.services import invite, send_invitation_email
from apps.projects.access import access_for
from apps.projects.models import ProjectKind, Side, Team, TeamMember, TransactionType
from apps.projects.services import create_project

from . import services as rfi_services
from .access import RfiAccess
from .models import Certificate, Supplier, Vendor

FIELDS = ("name", "email", "address", "category", "goods", "workforce_size", "certificates", "parent_id")


class SupplierSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    email = serializers.EmailField()
    address = serializers.CharField(allow_blank=True, required=False, default="")
    category = serializers.CharField(allow_blank=True, required=False, default="")
    goods = serializers.CharField(allow_blank=True, required=False, default="")
    workforce_size = serializers.IntegerField(min_value=0, max_value=10_000_000, allow_null=True, required=False, default=None)
    certificates = serializers.ListField(child=serializers.CharField(), required=False, default=list)
    parent_id = serializers.CharField(allow_null=True, allow_blank=True, required=False, default=None)

    def validate_name(self, v):
        v = v.strip()
        if not v:
            raise serializers.ValidationError("Enter the supplier's name.")
        return v

    def validate_email(self, v):
        return v.strip().lower()

    def validate_certificates(self, v):
        out = []
        for c in v:
            c = _certificate(c)
            if c is None:
                raise serializers.ValidationError("Certificates are ISO 9001, ISO 14001 or OHSAS 18001.")
            if c not in out:
                out.append(c)
        return out


def _certificate(text: str) -> str | None:
    """'ISO 9001', 'iso_9001', 'ISO9001' all mean ISO_9001."""
    key = "".join(ch for ch in (text or "").upper() if ch.isalnum())
    for c in Certificate.values:
        if key == c.replace("_", ""):
            return c
    return None


def supplier_dict(s: Supplier, children: list[str]):
    return {
        "id": s.id,
        "parent_id": s.parent_id,
        "vendor_id": s.vendor_id,
        "name": s.name,
        "email": s.email,
        "address": s.address,
        "category": s.category,
        "goods": s.goods,
        "workforce_size": s.workforce_size,
        "certificates": s.certificates,
        "children_ids": children,
        "created_at": s.created_at,
    }


def chain(root: Vendor) -> list[Supplier]:
    return list(Supplier.objects.filter(root=root, deleted_at__isnull=True))


def _own_vendor(org, user, data) -> Vendor:
    """The vendor record that tracks a supplier's requests: an existing one with the same
    email, or a new one kept out of the vendor list."""
    v = Vendor.objects.filter(organization=org, email__iexact=data["email"], deleted_at__isnull=True).order_by("is_supplier", "created_at").first()
    if v:
        return v
    return Vendor.objects.create(
        organization=org, name=data["name"], email=data["email"], address=data.get("address") or "",
        goods_and_services=data.get("goods") or "", category=data.get("category") or "", is_supplier=True, created_by=user,
    )


def _check_parent(root: Vendor, supplier: Supplier | None, parent_id: str | None) -> Supplier | None:
    if not parent_id:
        return None
    parent = Supplier.objects.filter(id=parent_id, root=root, deleted_at__isnull=True).first()
    if parent is None:
        raise serializers.ValidationError({"parent_id": "Choose a supplier in this supply chain."})
    if supplier is not None:
        node, seen = parent, set()
        while node is not None and node.id not in seen:
            if node.id == supplier.id:
                raise DueError("A supplier can't supply itself, directly or through others.", code="supplier_loop", status_code=422)
            seen.add(node.id)
            node = node.parent
    return parent


class ChainView(APIView):
    permission_classes = [IsOrgInternal]

    def root(self, request, pk) -> Vendor:
        return get_object_or_404(Vendor, pk=pk, organization=request.organization, deleted_at__isnull=True, is_supplier=False)


class SuppliersView(ChainView):
    def get(self, request, pk):
        root = self.root(request, pk)
        rows = chain(root)
        kids: dict[str | None, list[str]] = {}
        for s in rows:
            kids.setdefault(s.parent_id, []).append(s.id)
        return R({
            "vendor": {"id": root.id, "name": root.name, "email": root.email},
            "suppliers": [supplier_dict(s, kids.get(s.id, [])) for s in rows],
            "certificates": [{"value": c.value, "label": c.label} for c in Certificate],
        })

    def post(self, request, pk):
        """One supplier, or {"suppliers": [...]} from a spreadsheet (all or nothing)."""
        root = self.root(request, pk)
        rows = request.data.get("suppliers")
        single = not isinstance(rows, list)
        rows = [request.data] if single else rows
        if not rows:
            raise serializers.ValidationError({"suppliers": "The file has no suppliers."})
        if len(rows) > 2000:
            raise serializers.ValidationError({"suppliers": "Import 2,000 suppliers at most at a time."})
        made = []
        with transaction.atomic():
            for i, row in enumerate(rows, start=2):
                ser = SupplierSerializer(data=row)
                if not ser.is_valid():
                    if single:
                        raise serializers.ValidationError(ser.errors)
                    field, msg = next(iter(ser.errors.items()))
                    raise DueError(f"Row {i}: {field}: {msg[0]}", code="invalid_import", status_code=422)
                d = ser.validated_data
                # An import may put every row under one supplier chosen in the dialog.
                parent = _check_parent(root, None, d.get("parent_id") or (None if single else request.data.get("parent_id")))
                made.append(Supplier.objects.create(
                    organization=request.organization, root=root, vendor=_own_vendor(request.organization, request.user, d), parent=parent,
                    name=d["name"], email=d["email"], address=d["address"], category=d["category"], goods=d["goods"],
                    workforce_size=d["workforce_size"], certificates=d["certificates"], created_by=request.user,
                ))
        if single:
            return R(supplier_dict(made[0], []), status=201)
        return R({"created": len(made)}, status=201)


class SupplierView(ChainView):
    def _get(self, request, pk, sid) -> tuple[Vendor, Supplier]:
        root = self.root(request, pk)
        return root, get_object_or_404(Supplier, pk=sid, root=root, deleted_at__isnull=True)

    def patch(self, request, pk, sid):
        root, s = self._get(request, pk, sid)
        unknown = set(request.data) - set(FIELDS)
        if unknown:
            raise serializers.ValidationError({sorted(unknown)[0]: "Can't be changed here."})
        current = {f: getattr(s, f) for f in FIELDS}
        ser = SupplierSerializer(data={**current, **request.data})
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        with transaction.atomic():
            s.parent = _check_parent(root, s, d.get("parent_id"))
            for f in ("name", "address", "category", "goods", "workforce_size", "certificates"):
                setattr(s, f, d[f])
            if d["email"] != s.email:
                s.email = d["email"]
                s.vendor = _own_vendor(request.organization, request.user, d)
            s.save()
        kids = list(Supplier.objects.filter(parent=s, deleted_at__isnull=True).values_list("id", flat=True))
        return R(supplier_dict(s, kids))

    def delete(self, request, pk, sid):
        _, s = self._get(request, pk, sid)
        with transaction.atomic():
            Supplier.objects.filter(parent=s, deleted_at__isnull=True).update(parent=s.parent)
            s.deleted_at = timezone.now()
            s.parent = None
            s.save(update_fields=["deleted_at", "parent", "updated_at"])
        return R(status=204)


def parse_due(value):
    if not value:
        return None
    try:
        return datetime.date.fromisoformat(str(value)[:10])
    except ValueError:
        raise serializers.ValidationError({"due_date": "Use a date like 2027-03-31."}) from None


def gather_questions(org, set_ids, template_ids):
    """The questions of the chosen questionnaire sets and library templates, each with
    where it came from (so a vendor can later submit that questionnaire)."""
    from apps.knowledge.models import QuestionnaireSet
    from apps.review.models import Template

    from .views import _template_questions

    sets = list(QuestionnaireSet.objects.filter(id__in=set_ids or [], organization=org, deleted_at__isnull=True))
    templates = list(Template.visible_to(org.id).filter(id__in=template_ids or [], kind__in=["QUESTIONNAIRE", "RFI_LIST"]))
    questions: list[tuple[dict, dict]] = []
    for qs_ in sets:
        questions += [({"question": q["question"], "details": q.get("details") or "", "priority": q.get("priority") or ""}, {"source_set": qs_}) for q in qs_.questions]
    for t in templates:
        questions += [({"question": text, "details": desc}, {"template": t}) for text, desc in _template_questions(t)]
    return sets, questions


def deliver(request, project, recipients, sets, questions, due) -> int:
    """Send `questions` to each recipient (name, email, vendor) in `project`: a team of
    their own (so recipients never see each other's requests), the requests raised for
    them, and an invitation if they aren't in the organization yet. Returns how many
    were invited. Run inside a transaction."""
    from apps.knowledge.models import QuestionnaireSetLink

    org = request.organization
    access = access_for(request.membership, project)
    ra = RfiAccess(access, request.membership)
    room = Room(access, request.membership)
    used = set(Team.objects.filter(project=project).values_list("name", flat=True))
    invited = 0
    for name, email, vendor in recipients:
        team_name, n = name[:110], 2
        while team_name in used:
            team_name, n = f"{name[:104]} ({n})", n + 1
        used.add(team_name)
        team = Team.objects.create(project=project, name=team_name, side=Side.SELL, flags=[])
        user = User.objects.filter(email__iexact=email).first()
        member = user and Membership.objects.filter(organization=org, user=user).exists()
        if member:
            TeamMember.objects.create(team=team, user=user)
        else:
            pending = Invitation.objects.pending().filter(organization=org, email__iexact=email).first()
            if pending:
                pending.team_ids = [*pending.team_ids, team.id]
                pending.save(update_fields=["team_ids", "updated_at"])
                transaction.on_commit(lambda inv=pending: send_invitation_email(inv))
            else:
                inv = invite(org=org, inviter=request.user, email=email, role=Role.VENDOR, name=name, team_ids=[team.id], send=False)
                transaction.on_commit(lambda inv=inv: send_invitation_email(inv))
            invited += 1
        for q, source in questions:
            rfi_services.create(ra, request.user, room, {
                **q, "due_date": due, "audience_team_ids": [team.id], "assignee_ids": [user.id] if member else [],
            }, vendor=vendor, **source)
        for qs in sets:
            QuestionnaireSetLink.objects.create(set=qs, project=project, vendor=vendor, version=qs.version, created=len(qs.questions), attached_by=request.user)
    return invited


class SendView(ChainView):
    """Send questionnaires to suppliers in a chain, in a new questionnaire project."""

    def post(self, request, pk):
        root = self.root(request, pk)
        org = request.organization
        name = (request.data.get("name") or "").strip()
        if not name:
            raise serializers.ValidationError({"name": "Name the project."})
        due = parse_due(request.data.get("due_date"))
        ids = list(dict.fromkeys(request.data.get("supplier_ids") or []))
        suppliers = list(Supplier.objects.filter(root=root, id__in=ids, deleted_at__isnull=True))
        if not suppliers or len(suppliers) != len(ids):
            raise serializers.ValidationError({"supplier_ids": "Choose suppliers in this supply chain."})
        sets, questions = gather_questions(org, request.data.get("questionnaire_set_ids"), request.data.get("template_ids"))
        if not questions:
            raise DueError("Choose at least one questionnaire with questions in it.", code="empty_questionnaire", status_code=422)
        with transaction.atomic():
            project = create_project(organization=org, creator=request.user, name=name[:255], kind=ProjectKind.SEND_QUESTIONNAIRE,
                                     transaction_type=TransactionType.TENDER, target_date=due)
            invited = deliver(request, project, [(s.name, s.email, s.vendor) for s in suppliers], sets, questions, due)
        return R({
            "project": {"id": project.id, "slug": project.slug, "name": project.name},
            "suppliers": len(suppliers), "requests": len(questions) * len(suppliers), "invited": invited,
        }, status=201)
