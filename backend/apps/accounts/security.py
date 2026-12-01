"""Two-factor sign-in, passkeys, re-authentication and the session list."""

import json
from datetime import timedelta

from django.contrib.auth import login
from django.contrib.sessions.backends.base import SessionBase
from django.utils import timezone
from importlib import import_module
from django.conf import settings
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.exceptions import InvalidAuthenticationResponse, InvalidRegistrationResponse
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from apps.audit.services import record as audit
from apps.core.exceptions import DueError, Forbidden

from . import mfa
from .base import AuthThrottle, PublicView
from .models import Passkey, RecoveryCode, TotpDevice, User, UserSession

BACKEND = "apps.accounts.backends.EmailBackend"
REG_CHALLENGE = "webauthn_reg"
AUTH_CHALLENGE = "webauthn_auth"


def _me(request):
    from .views import me_payload

    return me_payload(request)


def finish_sign_in(request, user: User, method: str):
    mfa.clear_pending(request)
    login(request, user, backend=BACKEND)
    mfa.mark_authenticated(request)
    audit(request, "auth.second_factor", actor=user, organization_id="", target=("user", user.id), data={"method": method})
    return Response(_me(request))


def mfa_challenge(request, user: User):
    """Answer of a sign-in path that still needs the second factor."""
    mfa.begin_pending(request, user)
    return Response({"mfa_required": True, "methods": mfa.methods(user)})


def require_reauth(request):
    if not mfa.recently_authenticated(request):
        raise DueError("Confirm it's you first.", code="reauth_required", status_code=403)


class MfaSignInView(PublicView):
    """POST {code} or {recovery_code} to finish a pending sign-in."""

    def post(self, request):
        user = mfa.pending_user(request)
        if not user:
            mfa.clear_pending(request)
            raise Forbidden("This sign-in expired. Enter your email and password again.", code="mfa_expired")
        code, recovery = request.data.get("code"), request.data.get("recovery_code")
        ok = (isinstance(code, str) and mfa.verify_totp(user, code)) or (isinstance(recovery, str) and mfa.use_recovery_code(user, recovery))
        if not ok:
            left = mfa.count_failure(request)
            audit(request, "auth.second_factor_failed", actor=user, organization_id="", target=("user", user.id))
            if left <= 0:
                mfa.clear_pending(request)
                raise Forbidden("Too many wrong codes. Enter your email and password again.", code="mfa_expired")
            raise Forbidden("That code isn't right.", code="invalid_code")
        return finish_sign_in(request, user, "recovery_code" if recovery and not code else "totp")


class PasskeyOptionsView(PublicView):
    """Options for signing in with a passkey. With a pending sign-in, only
    that person's passkeys are offered; otherwise any discoverable one."""

    def post(self, request):
        user = mfa.pending_user(request)
        allow = [PublicKeyCredentialDescriptor(id=base64url_to_bytes(p.credential_id)) for p in Passkey.objects.filter(user=user)] if user else None
        opts = generate_authentication_options(rp_id=mfa.rp_id(), allow_credentials=allow, user_verification=UserVerificationRequirement.PREFERRED)
        request.session[AUTH_CHALLENGE] = bytes_to_base64url(opts.challenge)
        return Response(json.loads(options_to_json(opts)))


class PasskeySignInView(PublicView):
    def post(self, request):
        challenge = request.session.pop(AUTH_CHALLENGE, None)
        cred = request.data.get("credential")
        if not challenge or not isinstance(cred, dict):
            raise Forbidden("Start the passkey sign-in again.", code="passkey_failed")
        pk = Passkey.objects.select_related("user").filter(credential_id=cred.get("id") or cred.get("rawId") or "").first()
        pending = mfa.pending_user(request)
        if not pk or not pk.user.is_active or (pending and pk.user_id != pending.id):
            raise Forbidden("That passkey isn't registered with Due.", code="passkey_failed")
        try:
            v = verify_authentication_response(
                credential=cred, expected_challenge=base64url_to_bytes(challenge), expected_rp_id=mfa.rp_id(),
                expected_origin=mfa.origin(), credential_public_key=bytes(pk.public_key), credential_current_sign_count=pk.sign_count,
                require_user_verification=False,
            )
        except InvalidAuthenticationResponse as exc:
            raise Forbidden("The passkey couldn't be verified.", code="passkey_failed") from exc
        if not pk.user.is_verified:
            raise Forbidden("Confirm your email first. We can send the link again.", code="email_unverified")
        pk.sign_count, pk.last_used_at = v.new_sign_count, timezone.now()
        pk.save(update_fields=["sign_count", "last_used_at"])
        return finish_sign_in(request, pk.user, "passkey")


class ReauthView(APIView):
    """POST {password} or {code}: confirms it's still you before a
    sensitive change (valid for ten minutes)."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "auth"

    throttle_classes = [AuthThrottle]

    def post(self, request):
        u = request.user
        pw, code = request.data.get("password"), request.data.get("code")
        ok = (isinstance(pw, str) and u.has_usable_password() and u.check_password(pw)) or (isinstance(code, str) and mfa.verify_totp(u, code))
        if not ok:
            audit(request, "auth.reauth_failed", organization_id="", target=("user", u.id))
            raise Forbidden("That isn't right.", code="invalid_credentials")
        mfa.mark_authenticated(request)
        return Response({"ok": True})


def _session_dict(s: UserSession, current_key):
    return {"id": s.id, "ip": s.ip, "user_agent": s.user_agent, "created_at": s.created_at, "last_seen_at": s.last_seen_at, "current": s.session_key == current_key}


class SecurityView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        u = request.user
        dev = TotpDevice.objects.filter(user=u, confirmed_at__isnull=False).first()
        return Response({
            "totp": {"enabled": bool(dev), "confirmed_at": dev.confirmed_at if dev else None},
            "recovery_codes_left": RecoveryCode.objects.filter(user=u, used_at__isnull=True).count(),
            "passkeys": [{"id": p.id, "name": p.name, "created_at": p.created_at, "last_used_at": p.last_used_at, "backed_up": p.backed_up} for p in u.passkeys.all()],
            "sessions": [_session_dict(s, request.session.session_key) for s in u.sessions.filter(last_seen_at__gte=timezone.now() - timedelta(seconds=settings.SESSION_COOKIE_AGE))[:30]],
            "has_password": u.has_usable_password(),
            "reauthenticated": mfa.recently_authenticated(request),
        })


class TotpView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        """Start setting up an authenticator app (replaces an unconfirmed one)."""
        if TotpDevice.objects.filter(user=request.user, confirmed_at__isnull=False).exists():
            raise DueError("An authenticator app is already set up. Remove it first.", code="totp_exists", status_code=409)
        return Response(mfa.start_totp(request.user))

    def delete(self, request):
        require_reauth(request)
        TotpDevice.objects.filter(user=request.user).delete()
        if not Passkey.objects.filter(user=request.user).exists():
            RecoveryCode.objects.filter(user=request.user).delete()
        audit(request, "security.totp_removed", organization_id="", target=("user", request.user.id))
        return Response(status=204)


class TotpConfirmView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        dev = TotpDevice.objects.filter(user=request.user).first()
        if not dev or dev.confirmed_at:
            raise DueError("Start the setup again.", code="totp_not_started", status_code=409)
        if not mfa.verify_totp(request.user, request.data.get("code") or "", confirmed=False):
            raise Forbidden("That code isn't right. Check the time on your phone and try again.", code="invalid_code")
        codes = mfa.new_recovery_codes(request.user) if not RecoveryCode.objects.filter(user=request.user, used_at__isnull=True).exists() else []
        mfa.mark_authenticated(request)
        audit(request, "security.totp_enabled", organization_id="", target=("user", request.user.id))
        return Response({"recovery_codes": codes})


class RecoveryCodesView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        require_reauth(request)
        if not mfa.has_mfa(request.user):
            raise DueError("Turn on two-step sign-in first.", code="mfa_off", status_code=409)
        codes = mfa.new_recovery_codes(request.user)
        audit(request, "security.recovery_codes_regenerated", organization_id="", target=("user", request.user.id))
        return Response({"recovery_codes": codes})


class PasskeyRegisterOptionsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        u = request.user
        opts = generate_registration_options(
            rp_id=mfa.rp_id(), rp_name="Due", user_name=u.email, user_id=u.id.encode(), user_display_name=u.name or u.email,
            exclude_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(p.credential_id)) for p in u.passkeys.all()],
            authenticator_selection=AuthenticatorSelectionCriteria(resident_key=ResidentKeyRequirement.REQUIRED, user_verification=UserVerificationRequirement.PREFERRED),
        )
        request.session[REG_CHALLENGE] = bytes_to_base64url(opts.challenge)
        return Response(json.loads(options_to_json(opts)))


class PasskeysView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        challenge = request.session.pop(REG_CHALLENGE, None)
        cred = request.data.get("credential")
        if not challenge or not isinstance(cred, dict):
            raise DueError("Start adding the passkey again.", code="passkey_failed", status_code=409)
        if request.user.passkeys.count() >= 20:
            raise DueError("You can keep up to 20 passkeys.", code="too_many_passkeys", status_code=422)
        try:
            v = verify_registration_response(credential=cred, expected_challenge=base64url_to_bytes(challenge), expected_rp_id=mfa.rp_id(), expected_origin=mfa.origin())
        except InvalidRegistrationResponse as exc:
            raise DueError("The passkey couldn't be verified.", code="passkey_failed", status_code=422) from exc
        name = (request.data.get("name") or "").strip()[:80] or "Passkey"
        transports = (cred.get("response") or {}).get("transports") or []
        pk = Passkey.objects.create(
            user=request.user, name=name, credential_id=bytes_to_base64url(v.credential_id), public_key=v.credential_public_key,
            sign_count=v.sign_count, transports=transports if isinstance(transports, list) else [], backed_up=bool(v.credential_backed_up),
        )
        codes = [] if RecoveryCode.objects.filter(user=request.user, used_at__isnull=True).exists() else mfa.new_recovery_codes(request.user)
        audit(request, "security.passkey_added", organization_id="", target=("passkey", pk.id), data={"name": name})
        return Response({"id": pk.id, "name": pk.name, "created_at": pk.created_at, "recovery_codes": codes}, status=201)


class PasskeyView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        p = Passkey.objects.filter(user=request.user, id=pk).first()
        if not p:
            raise DueError("Not found.", code="not_found", status_code=404)
        name = (request.data.get("name") or "").strip()[:80]
        if not name:
            raise serializers.ValidationError({"name": "Give it a name."})
        p.name = name
        p.save(update_fields=["name"])
        return Response({"id": p.id, "name": p.name})

    def delete(self, request, pk):
        require_reauth(request)
        n, _ = Passkey.objects.filter(user=request.user, id=pk).delete()
        if not n:
            raise DueError("Not found.", code="not_found", status_code=404)
        if not mfa.has_mfa(request.user):
            RecoveryCode.objects.filter(user=request.user).delete()
        audit(request, "security.passkey_removed", organization_id="", target=("passkey", pk))
        return Response(status=204)


def _store(key) -> SessionBase:
    return import_module(settings.SESSION_ENGINE).SessionStore(session_key=key)


def end_session(s: UserSession):
    _store(s.session_key).delete()
    s.delete()


class SessionView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        s = UserSession.objects.filter(user=request.user, id=pk).first()
        if not s:
            raise DueError("Not found.", code="not_found", status_code=404)
        if s.session_key == request.session.session_key:
            raise DueError("Use Sign out to end this session.", code="current_session", status_code=409)
        end_session(s)
        audit(request, "security.session_revoked", organization_id="", target=("session", pk))
        return Response(status=204)


class OtherSessionsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        others = UserSession.objects.filter(user=request.user).exclude(session_key=request.session.session_key)
        n = 0
        for s in others:
            end_session(s)
            n += 1
        audit(request, "security.sessions_revoked", organization_id="", target=("user", request.user.id), data={"count": n})
        return Response({"revoked": n})
