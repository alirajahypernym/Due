"""A project's entities: the people and organizations that are parties to the deal.

GET/POST     /projects/{key}/entities
PATCH/DELETE /projects/{key}/entities/{id}

Internal project members add and edit them (reviewers need to while answering);
project managers delete them. Clients and vendors can read the names that appear in
what they're shown, but not this list."""

from __future__ import annotations

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from apps.core.exceptions import Forbidden
from apps.dataroom.room import EXTERNAL_ROLES
from apps.dataroom.views import RoomView

from .models import Entity

FIELDS = ["name", "title", "kind", "acting_role", "reg_address", "region", "company_number", "abn", "arbn", "trust_name", "trust_abn"]

# What an export can print about each entity, in order (legacy "customize export").
EXPORT_FIELDS = {
    "name": "Name", "title": "Title", "kind": "Entity type", "acting_role": "Acting as", "reg_address": "Registered address",
    "region": "Region", "company_number": "Company number", "abn": "ABN", "arbn": "ARBN", "trust_name": "Trust name", "trust_abn": "Trust ABN",
}


class EntitySerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    acting_role_label = serializers.CharField(source="get_acting_role_display", read_only=True)
    region_label = serializers.CharField(source="get_region_display", read_only=True)

    class Meta:
        model = Entity
        fields = ["id", *FIELDS, "kind_label", "acting_role_label", "region_label", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_name(self, v):
        v = " ".join((v or "").split())
        if not v:
            raise serializers.ValidationError("Enter the full legal name.")
        return v

    def validate(self, data):
        kind = data.get("kind", getattr(self.instance, "kind", None))
        region = data.get("region", getattr(self.instance, "region", Entity.Region.OTHER))
        role = data.get("acting_role", getattr(self.instance, "acting_role", ""))
        # Fields that don't apply are cleared, so a person never keeps a company number.
        if kind == Entity.Kind.PERSON:
            data["company_number"] = data["abn"] = data["arbn"] = ""
        if region != Entity.Region.AU:
            data["abn"] = data["arbn"] = ""
        if role != Entity.ActingRole.ACTING_AS_TRUSTEE:
            data["trust_name"] = data["trust_abn"] = ""
        return data


class EntityView(RoomView):
    write = True

    def check(self, request, manage=False):
        if request.membership.role in EXTERNAL_ROLES and not self.access.is_manager:
            raise Forbidden("Clients and vendors can't change a project's entities.")
        if manage and not self.access.is_manager:
            raise Forbidden("Only project managers can delete entities.")

    def live(self):
        return Entity.objects.filter(project=self.access.project, deleted_at__isnull=True)


class EntitiesView(EntityView):
    def get(self, request, key):
        self.check(request)
        return Response({"entities": EntitySerializer(self.live(), many=True).data, "export_fields": [{"value": k, "label": v} for k, v in EXPORT_FIELDS.items()]})

    def post(self, request, key):
        self.check(request)
        ser = EntitySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        e = ser.save(project=self.access.project, created_by=request.user)
        return Response(EntitySerializer(e).data, status=201)


class EntityDetailView(EntityView):
    def patch(self, request, key, entity_id):
        self.check(request)
        e = get_object_or_404(self.live(), pk=entity_id)
        ser = EntitySerializer(e, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        return Response(EntitySerializer(ser.save()).data)

    def delete(self, request, key, entity_id):
        self.check(request, manage=True)
        e = get_object_or_404(self.live(), pk=entity_id)
        e.deleted_at = timezone.now()
        e.save(update_fields=["deleted_at"])
        return Response(status=204)


def describe(e: Entity, fields: list[str] | None) -> str:
    """An entity as report text: its name, plus the chosen details in brackets."""
    if not fields:
        return e.name
    parts = []
    for f in fields:
        if f == "name":
            continue
        value = {"kind": e.get_kind_display(), "acting_role": e.get_acting_role_display() if e.acting_role else "", "region": e.get_region_display()}.get(f, getattr(e, f, ""))
        if value:
            parts.append(f"{EXPORT_FIELDS[f]}: {value}")
    head = e.name if "name" in fields or not parts else ""
    return f"{head} ({'; '.join(parts)})".strip() if parts else head


def join_names(names: list[str]) -> str:
    """'A', 'A and B', 'A, B and C', as legacy wrote them."""
    if len(names) < 3:
        return " and ".join(names)
    return ", ".join(names[:-1]) + " and " + names[-1]
