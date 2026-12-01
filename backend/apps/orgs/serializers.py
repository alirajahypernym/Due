from rest_framework import serializers

from apps.core.text import clean_text

from .models import Invitation, Membership, Organization, Role


class OrganizationSerializer(serializers.ModelSerializer):
    seats_used = serializers.IntegerField(read_only=True)
    trial_days_left = serializers.IntegerField(read_only=True, allow_null=True)
    is_read_only = serializers.BooleanField(read_only=True)
    role = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Organization
        fields = [
            "id",
            "name",
            "slug",
            "plan",
            "max_seats",
            "seats_used",
            "trial_ends_at",
            "trial_days_left",
            "is_read_only",
            "use_cases",
            "owner_id",
            "role",
            "logo_url",
            "created_at",
        ]
        read_only_fields = [f for f in fields if f not in ("name",)]

    def get_logo_url(self, org):
        from apps.core.images import url

        return url(org.logo_key)

    def get_role(self, org):
        m = self.context.get("membership")
        return m.role if m and m.organization_id == org.id else None

    def validate_name(self, value):
        value = clean_text(value)
        if not value:
            raise serializers.ValidationError("Enter the organization's name.")
        return value


class InviteSerializer(serializers.Serializer):
    email = serializers.EmailField()
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=[r for r in Role.choices if r[0] != Role.OWNER])

    def validate_email(self, value):
        return value.strip().lower()


class OnboardSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    use_cases = serializers.ListField(child=serializers.CharField(max_length=40), required=False, default=list)
    invites = InviteSerializer(many=True, required=False, default=list)

    def validate_name(self, value):
        value = clean_text(value)
        if not value:
            raise serializers.ValidationError("Enter your organization's name.")
        return value


class PersonSerializer(serializers.Serializer):
    id = serializers.CharField()
    name = serializers.CharField()
    email = serializers.EmailField()
    initials = serializers.CharField()


class MemberSerializer(serializers.ModelSerializer):
    user = PersonSerializer()
    joined_at = serializers.DateTimeField(source="created_at")

    class Meta:
        model = Membership
        fields = ["user", "role", "joined_at"]


class InvitationSerializer(serializers.ModelSerializer):
    invited_by = PersonSerializer()
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    is_open = serializers.BooleanField(read_only=True)

    class Meta:
        model = Invitation
        fields = [
            "id",
            "email",
            "name",
            "role",
            "status",
            "is_open",
            "invited_by",
            "organization_name",
            "expires_at",
            "created_at",
        ]


class RoleSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=Role.choices)


class SwitchSerializer(serializers.Serializer):
    organization_id = serializers.CharField()
