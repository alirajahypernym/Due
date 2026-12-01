from rest_framework import serializers

from apps.dataroom.present import person
from apps.projects.models import TeamMember

from .models import Risk, RiskCategory, RiskRating, RiskStatus

INSURANCE = ["Professional indemnity", "Public liability", "Product liability", "Cyber", "Directors and officers", "Property", "Business interruption", "Workers compensation", "Other"]


class RiskSerializer(serializers.ModelSerializer):
    owner_ids = serializers.ListField(child=serializers.CharField(), write_only=True, required=False)
    document_ids = serializers.ListField(child=serializers.CharField(), write_only=True, required=False)
    owners = serializers.SerializerMethodField()
    documents = serializers.SerializerMethodField()
    key_issue_id = serializers.CharField(read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    risk_level_label = serializers.CharField(source="get_risk_level_display", read_only=True)
    created_by = serializers.SerializerMethodField()
    comment_count = serializers.IntegerField(read_only=True, default=0)
    max_possible_loss = serializers.DecimalField(max_digits=18, decimal_places=2, required=False, allow_null=True, min_value=0)
    max_probable_loss = serializers.DecimalField(max_digits=18, decimal_places=2, required=False, allow_null=True, min_value=0)

    class Meta:
        model = Risk
        fields = [
            "id", "reference", "key_issue_id", "scope", "status", "status_label", "event", "description", "category",
            "category_label", "causes", "controls", "consequences", "risk_level", "risk_level_label", "residual_risk",
            "max_possible_loss_currency", "max_possible_loss", "max_probable_loss_currency", "max_probable_loss",
            "tolerance", "key_risk_indicators", "actions", "critical_success_factors", "review_date", "insurance_types",
            "recommendation_title", "recommendation", "owners", "owner_ids", "documents", "document_ids", "created_by",
            "created_at", "updated_at", "comment_count",
        ]
        read_only_fields = ["id", "reference", "key_issue_id", "scope", "created_at", "updated_at", "recommendation_title", "recommendation"]
        extra_kwargs = {
            "status": {"choices": RiskStatus.choices},
            "category": {"choices": [("", "None"), *RiskCategory.choices]},
            "risk_level": {"choices": RiskRating.choices},
        }

    def get_owners(self, r):
        return [person(u) for u in r.owners.all()]

    def get_documents(self, r):
        return [{"id": d.id, "name": d.name} for d in r.documents.all() if d.deleted_at is None]

    def get_created_by(self, r):
        return person(r.created_by)

    def validate_insurance_types(self, v):
        if not isinstance(v, list) or any(x not in INSURANCE for x in v):
            raise serializers.ValidationError("Pick from the listed insurance types.")
        return v

    def validate(self, attrs):
        project = self.context["project"]
        event = attrs.get("event", getattr(self.instance, "event", "")) or ""
        desc = attrs.get("description", getattr(self.instance, "description", "")) or ""
        if not event.strip() and not desc.strip():
            raise serializers.ValidationError({"event": "Describe the event or the risk."})
        for side in ("max_possible_loss", "max_probable_loss"):
            if attrs.get(side) is not None and not (attrs.get(f"{side}_currency") or getattr(self.instance, f"{side}_currency", "")):
                raise serializers.ValidationError({f"{side}_currency": "Choose a currency."})
        if "owner_ids" in attrs:
            members = set(TeamMember.objects.filter(team__project=project, team__deleted_at__isnull=True).values_list("user_id", flat=True))
            if any(o not in members for o in attrs["owner_ids"]):
                raise serializers.ValidationError({"owner_ids": "Owners must be on one of the project's teams."})
        if "document_ids" in attrs:
            room = self.context["room"]
            if any(d not in room.full for d in attrs["document_ids"]):
                raise serializers.ValidationError({"document_ids": "Pick documents from this project's data room."})
        for f in ("event", "description", "causes", "controls", "consequences", "residual_risk", "tolerance", "key_risk_indicators", "actions", "critical_success_factors"):
            if f in attrs and attrs[f] is not None:
                attrs[f] = attrs[f].strip()
        return attrs

    def _relations(self, risk, owner_ids, document_ids):
        if owner_ids is not None:
            risk.owners.set(owner_ids)
        if document_ids is not None:
            risk.documents.set(document_ids)

    def create(self, validated):
        owner_ids = validated.pop("owner_ids", None)
        document_ids = validated.pop("document_ids", None)
        risk = Risk.objects.create(**validated)
        self._relations(risk, owner_ids, document_ids)
        return risk

    def update(self, risk, validated):
        owner_ids = validated.pop("owner_ids", None)
        document_ids = validated.pop("document_ids", None)
        risk = super().update(risk, validated)
        self._relations(risk, owner_ids, document_ids)
        return risk
