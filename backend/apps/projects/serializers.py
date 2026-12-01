from rest_framework import serializers

from apps.core.text import clean_text
from apps.orgs.serializers import PersonSerializer

from .models import ALL_FLAGS, Project, ProjectKind, Side, Team, TransactionType


class TeamSummarySerializer(serializers.ModelSerializer):
    members = serializers.SerializerMethodField()

    class Meta:
        model = Team
        fields = ["id", "name", "side", "is_managers", "flags", "members"]

    def get_members(self, team):
        return PersonSerializer([tm.user for tm in team.members.all()], many=True).data


class ProjectSerializer(serializers.ModelSerializer):
    creator = PersonSerializer(read_only=True)
    people = serializers.SerializerMethodField()
    is_archived = serializers.BooleanField(read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    transaction_type_label = serializers.CharField(source="get_transaction_type_display", read_only=True)
    last_visited_at = serializers.SerializerMethodField()
    cover_url = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = [
            "id",
            "slug",
            "name",
            "kind",
            "kind_label",
            "transaction_type",
            "transaction_type_label",
            "industry",
            "sector",
            "client_role",
            "description",
            "target_date",
            "review_date",
            "assessment_type",
            "applicable_laws",
            "cover_url",
            "is_archived",
            "archived_at",
            "ai_assistant_enabled",
            "show_index_to_clients",
            "creator",
            "people",
            "created_at",
            "updated_at",
            "last_visited_at",
        ]
        read_only_fields = ["id", "slug", "kind", "creator", "created_at", "updated_at", "archived_at", "assessment_type", "applicable_laws"]

    def get_cover_url(self, project):
        from apps.core.images import url

        return url(project.cover_image_key)

    def get_people(self, project):
        from .access import people_visible_to

        request = self.context.get("request")
        visible = people_visible_to(getattr(request, "membership", None), project) if request else None
        seen = {}
        for team in project.teams.all():
            if team.deleted_at:
                continue
            for tm in team.members.all():
                if visible is None or tm.user_id in visible:
                    seen.setdefault(tm.user_id, tm.user)
        return PersonSerializer(list(seen.values())[:12], many=True).data

    def get_last_visited_at(self, project):
        return getattr(project, "my_last_visit", None)

    def validate_name(self, value):
        value = clean_text(value)
        if not value:
            raise serializers.ValidationError("Give the project a name.")
        return value

    def validate_description(self, value):
        return (value or "").strip()


class CreateProjectSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    kind = serializers.ChoiceField(choices=ProjectKind.choices, default=ProjectKind.BLANK)
    transaction_type = serializers.ChoiceField(choices=TransactionType.choices, required=False)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    target_date = serializers.DateField(required=False, allow_null=True)

    def validate_name(self, value):
        value = clean_text(value)
        if not value:
            raise serializers.ValidationError("Give the project a name.")
        return value


class TeamWriteSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120, required=False)
    side = serializers.ChoiceField(choices=Side.choices, required=False)
    flags = serializers.ListField(child=serializers.ChoiceField(choices=ALL_FLAGS), required=False)

    def validate_name(self, value):
        value = clean_text(value)
        if not value:
            raise serializers.ValidationError("Give the team a name.")
        if value.lower() == Team.MANAGERS_NAME.lower():
            raise serializers.ValidationError("“Managers” is reserved for the project's managers.")
        return value


class AddMemberSerializer(serializers.Serializer):
    user_id = serializers.CharField()
