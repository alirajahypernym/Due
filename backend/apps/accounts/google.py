"""Sign in and sign up with Google (legacy /sign-in-with-google and /sign-up-with-google).

The browser gets an ID token from Google Identity Services and posts it here; the
token is checked against Google's keys, this app's client id and issuer. Google must
say the email is verified.

Differences from legacy: an existing account whose email Google has verified is
linked on first use (legacy refused anyone who hadn't signed up through Google), and
an account with an authenticator still asks for its code."""

from __future__ import annotations

from django.conf import settings
from django.contrib.auth import login
from django.utils import timezone
from rest_framework import serializers
from rest_framework.response import Response

from apps.core.exceptions import DueError, Forbidden

from . import mfa, security
from .base import PublicView
from .models import User
from .views import me_payload

ISSUERS = ("accounts.google.com", "https://accounts.google.com")


def verify(token: str) -> dict:
    """Google's claims for a valid ID token, or a 403."""
    from google.auth.transport import requests as g_requests
    from google.oauth2 import id_token

    client_id = getattr(settings, "GOOGLE_CLIENT_ID", "")
    if not client_id:
        raise DueError("Google sign-in isn't set up here.", code="google_disabled", status_code=404)
    if not isinstance(token, str) or not token or len(token) > 4096:
        raise serializers.ValidationError({"token": "Sign in with Google again."})
    try:
        claims = id_token.verify_oauth2_token(token, g_requests.Request(), client_id)
    except ValueError:
        raise Forbidden("Google couldn't confirm who you are. Try again.", code="google_invalid") from None
    if claims.get("iss") not in ISSUERS or not claims.get("sub") or not claims.get("email"):
        raise Forbidden("Google couldn't confirm who you are. Try again.", code="google_invalid")
    if not claims.get("email_verified"):
        raise Forbidden("Google hasn't verified this email address yet.", code="google_unverified")
    return claims


def _finish(request, user: User):
    if mfa.has_mfa(user):
        return security.mfa_challenge(request, user)
    login(request, user, backend="apps.accounts.backends.EmailBackend")
    mfa.mark_authenticated(request)
    return Response(me_payload(request))


class GoogleSignInView(PublicView):
    """POST {token}. Signs in, linking a verified account the first time; creates the
    account when `create` is true (the sign-up page) and none exists."""

    def post(self, request):
        claims = verify(request.data.get("token"))
        sub, email = claims["sub"], claims["email"].strip().lower()
        user = User.objects.filter(google_id=sub).first()
        if user is None:
            user = User.objects.filter(email__iexact=email).first()
            if user is not None:
                if user.google_id and user.google_id != sub:
                    raise Forbidden("This email is linked to a different Google account.", code="google_mismatch")
                if not user.is_verified:
                    # An unconfirmed account could have been registered by someone else
                    # with this address; Google's proof of the inbox settles it.
                    user.email_verified_at = timezone.now()
                    user.set_unusable_password()
                user.google_id = sub
                user.save()
            elif request.data.get("create"):
                user = User.objects.create_user(email=email, name=(claims.get("name") or email.split("@")[0])[:255], password=None,
                                                email_verified_at=timezone.now(), google_id=sub)
            else:
                raise Forbidden("There's no Due account for this Google account yet. Sign up first.", code="google_no_account")
        if not user.is_active:
            raise Forbidden("This account is switched off.", code="inactive")
        return _finish(request, user)


class GoogleConfigView(PublicView):
    def get(self, request):
        return Response({"client_id": getattr(settings, "GOOGLE_CLIENT_ID", "") or None})
