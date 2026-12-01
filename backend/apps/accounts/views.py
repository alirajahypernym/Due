"""Sign-up, sign-in, email verification, password recovery and the profile.

Public endpoints never answer 401 (the web app would sign the user out) and
never reveal whether an email has an account."""

from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from django.utils.decorators import method_decorator
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.exceptions import DueError, Forbidden
from apps.orgs.middleware import get_membership

from apps.audit.services import record as audit

from . import emails, mfa, security
from .models import NotificationSettings, User, UserSession
from .serializers import (
    ChangePasswordSerializer,
    EmailSerializer,
    MeSerializer,
    NotificationSettingsSerializer,
    ResetPasswordSerializer,
    SignInSerializer,
    SignUpSerializer,
    TokenSerializer,
)
from .tokens import read_reset_token, read_verify_token


from .base import AuthThrottle, PublicView  # noqa: E402


@method_decorator(ensure_csrf_cookie, name="get")
class CsrfView(PublicView):
    """Sets the CSRF cookie. The web app calls it once on load."""

    throttle_classes = []

    def get(self, request):
        return Response({"ok": True})


def me_payload(request):
    return MeSerializer(request.user, context={"membership": get_membership(request)}).data


class SignUpView(PublicView):
    def post(self, request):
        data = SignUpSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        email = data.validated_data["email"]
        existing = User.objects.filter(email__iexact=email).first()
        if existing and existing.is_verified:
            # Don't reveal the account exists; tell the owner instead.
            emails.send_password_reset(existing)
            return Response({"ok": True, "verification_sent": True}, status=status.HTTP_201_CREATED)
        with transaction.atomic():
            if existing:
                # An unverified account never proves ownership; whoever
                # verifies the address decides its password (fixes the
                # legacy pre-registration takeover).
                existing.name = data.validated_data["name"]
                existing.set_password(data.validated_data["password"])
                existing.save()
                user = existing
            else:
                user = User.objects.create_user(
                    email=email, password=data.validated_data["password"], name=data.validated_data["name"]
                )
                NotificationSettings.objects.create(user=user)
        emails.send_verification(user)
        return Response({"ok": True, "verification_sent": True}, status=status.HTTP_201_CREATED)


class ResendVerificationView(PublicView):
    throttle_scope = "auth_email"

    def post(self, request):
        data = EmailSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = User.objects.filter(email__iexact=data.validated_data["email"], email_verified_at__isnull=True).first()
        if user:
            emails.send_verification(user)
        return Response({"ok": True})


class VerifyEmailView(PublicView):
    def post(self, request):
        data = TokenSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = read_verify_token(data.validated_data["token"])
        if not user:
            raise Forbidden("This link has expired or was already used. Request a new one.", code="invalid_token")
        if not user.is_verified:
            user.email_verified_at = timezone.now()
            user.save(update_fields=["email_verified_at"])
        if mfa.has_mfa(user):
            return security.mfa_challenge(request, user)
        login(request, user, backend="apps.accounts.backends.EmailBackend")
        mfa.mark_authenticated(request)
        return Response(me_payload(request))


class SignInView(PublicView):
    def post(self, request):
        data = SignInSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = authenticate(request, email=data.validated_data["email"], password=data.validated_data["password"])
        if user is None:
            raise Forbidden("That email and password don't match.", code="invalid_credentials")
        if not user.is_verified:
            raise Forbidden("Confirm your email first. We can send the link again.", code="email_unverified")
        if mfa.has_mfa(user):
            return security.mfa_challenge(request, user)
        login(request, user)
        mfa.mark_authenticated(request)
        return Response(me_payload(request))


class SignOutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        if request.session.session_key:
            UserSession.objects.filter(session_key=request.session.session_key).delete()
        logout(request)  # flushes the server-side session
        return Response({"ok": True})


class ForgotPasswordView(PublicView):
    throttle_scope = "auth_email"

    def post(self, request):
        data = EmailSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = User.objects.filter(email__iexact=data.validated_data["email"], is_active=True).first()
        if user:
            emails.send_password_reset(user)
        return Response({"ok": True})


class ResetPasswordView(PublicView):
    def post(self, request):
        data = ResetPasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = read_reset_token(data.validated_data["token"])
        if not user:
            raise Forbidden("This link has expired or was already used. Request a new one.", code="invalid_token")
        try:
            validate_password(data.validated_data["password"], user)
        except Exception as exc:  # noqa: BLE001
            raise serializers.ValidationError({"password": list(getattr(exc, "messages", [str(exc)]))}) from exc
        user.set_password(data.validated_data["password"])
        if not user.is_verified:
            user.email_verified_at = timezone.now()
        user.save()
        # A reset signs every other device out.
        for s in UserSession.objects.filter(user=user):
            security.end_session(s)
        audit(request, "auth.password_reset", actor=user, organization_id="", target=("user", user.id))
        if mfa.has_mfa(user):
            return security.mfa_challenge(request, user)
        login(request, user, backend="apps.accounts.backends.EmailBackend")
        mfa.mark_authenticated(request)
        return Response(me_payload(request))


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(me_payload(request))

    def patch(self, request):
        ser = MeSerializer(request.user, data=request.data, partial=True, context={"membership": get_membership(request)})
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(me_payload(request))


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def put(self, request):
        data = ChangePasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = request.user
        if user.has_usable_password() and not user.check_password(data.validated_data.get("current_password") or ""):
            raise DueError("Your current password isn't right.", code="wrong_password")
        try:
            validate_password(data.validated_data["new_password"], user)
        except Exception as exc:  # noqa: BLE001
            raise serializers.ValidationError({"new_password": list(getattr(exc, "messages", [str(exc)]))}) from exc
        user.set_password(data.validated_data["new_password"])
        user.save()
        update_session_auth_hash(request, user)
        # Other devices are signed out by the password change.
        for s in UserSession.objects.filter(user=user).exclude(session_key=request.session.session_key):
            security.end_session(s)
        audit(request, "auth.password_changed", organization_id="", target=("user", user.id))
        return Response({"ok": True})


class NotificationSettingsView(APIView):
    permission_classes = [IsAuthenticated]

    def _obj(self, request):
        obj, _ = NotificationSettings.objects.get_or_create(user=request.user)
        return obj

    def get(self, request):
        return Response(NotificationSettingsSerializer(self._obj(request)).data)

    def patch(self, request):
        ser = NotificationSettingsSerializer(self._obj(request), data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)
