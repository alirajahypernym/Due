from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.core.text import clean_text
from apps.orgs.models import Membership

from .models import NotificationSettings, User


class MembershipSummarySerializer(serializers.ModelSerializer):
    id = serializers.CharField(source="organization.id")
    name = serializers.CharField(source="organization.name")
    slug = serializers.CharField(source="organization.slug")
    plan = serializers.CharField(source="organization.plan")
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Membership
        fields = ["id", "name", "slug", "plan", "role", "logo_url"]

    def get_logo_url(self, m):
        from apps.core.images import url

        return url(m.organization.logo_key)


class MeSerializer(serializers.ModelSerializer):
    initials = serializers.CharField(read_only=True)
    is_verified = serializers.BooleanField(read_only=True)
    has_password = serializers.SerializerMethodField()
    organizations = serializers.SerializerMethodField()
    active_organization_id = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "name",
            "initials",
            "theme",
            "is_verified",
            "has_password",
            "is_staff",
            "organizations",
            "active_organization_id",
        ]
        read_only_fields = ["id", "email", "is_staff"]

    def get_has_password(self, user):
        return user.has_usable_password()

    def get_organizations(self, user):
        qs = user.memberships.select_related("organization").filter(organization__deleted_at__isnull=True)
        return MembershipSummarySerializer(qs.order_by("organization__name"), many=True).data

    def get_active_organization_id(self, user):
        m = self.context.get("membership")
        return m.organization_id if m else None

    def validate_name(self, value):
        value = clean_text(value)
        if not value:
            raise serializers.ValidationError("Enter your name.")
        return value


class SignUpSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=255)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_name(self, value):
        value = clean_text(value)
        if not value:
            raise serializers.ValidationError("Enter your name.")
        return value

    def validate_email(self, value):
        return value.strip().lower()

    def validate(self, attrs):
        validate_password(attrs["password"], User(email=attrs["email"], name=attrs["name"]))
        return attrs


class SignInSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(trim_whitespace=False)


class EmailSerializer(serializers.Serializer):
    email = serializers.EmailField()


class TokenSerializer(serializers.Serializer):
    token = serializers.CharField()


class ResetPasswordSerializer(serializers.Serializer):
    token = serializers.CharField()
    password = serializers.CharField(trim_whitespace=False)


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(trim_whitespace=False, required=False, allow_blank=True)
    new_password = serializers.CharField(trim_whitespace=False)


class NotificationSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationSettings
        fields = ["level", "email", "own_activity"]
