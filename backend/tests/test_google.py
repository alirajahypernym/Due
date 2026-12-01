"""Sign in and sign up with Google."""

from unittest import mock

from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User

from .conftest import make_user
from .test_security import with_totp

U = "/api/v1/auth/google"


def claims(sub="g-1", email="gina@example.com", verified=True, name="Gina"):
    return {"iss": "https://accounts.google.com", "sub": sub, "email": email, "email_verified": verified, "name": name}


def post(c, body, c_=None):
    with mock.patch("google.oauth2.id_token.verify_oauth2_token", return_value=c_ or claims()):
        return c.post(U, body, format="json")


def test_google_needs_configuration(db, settings):
    settings.GOOGLE_CLIENT_ID = ""
    assert APIClient().post(U, {"token": "x"}, format="json").status_code == 404
    assert APIClient().get(f"{U}/config").json() == {"client_id": None}


def test_sign_up_sign_in_link_and_refusals(db, settings):
    settings.GOOGLE_CLIENT_ID = "client.apps.googleusercontent.com"
    c = APIClient()
    assert post(c, {"token": "t"}).json()["code"] == "google_no_account"
    r = post(c, {"token": "t", "create": True})
    assert r.status_code == 200 and r.json()["email"] == "gina@example.com"
    u = User.objects.get(email="gina@example.com")
    assert u.google_id == "g-1" and u.is_verified and not u.has_usable_password()
    assert post(APIClient(), {"token": "t"}).status_code == 200
    # Google must vouch for the email.
    assert post(APIClient(), {"token": "t"}, claims(verified=False)).json()["code"] == "google_unverified"
    # A verified account is linked the first time; a different Google account can't take it.
    make_user(email="olga@example.com")
    assert post(APIClient(), {"token": "t"}, claims(sub="g-2", email="olga@example.com")).status_code == 200
    assert User.objects.get(email="olga@example.com").google_id == "g-2"
    assert post(APIClient(), {"token": "t"}, claims(sub="g-3", email="olga@example.com")).json()["code"] == "google_mismatch"
    # Someone who pre-registered an address they don't own loses that password.
    squat = User.objects.create_user(email="ivy@example.com", name="Squatter", password="squatter-password-1")
    assert post(APIClient(), {"token": "t"}, claims(sub="g-4", email="ivy@example.com")).status_code == 200
    squat.refresh_from_db()
    assert not squat.has_usable_password() and squat.is_verified
    # Bad tokens are refused.
    with mock.patch("google.oauth2.id_token.verify_oauth2_token", side_effect=ValueError("bad")):
        assert APIClient().post(U, {"token": "t"}, format="json").json()["code"] == "google_invalid"


def test_google_still_asks_for_the_authenticator(db, settings):
    settings.GOOGLE_CLIENT_ID = "client.apps.googleusercontent.com"
    u = make_user(email="mfa@example.com")
    u.google_id = "g-9"
    u.save()
    with_totp(u)
    r = post(APIClient(), {"token": "t"}, claims(sub="g-9", email="mfa@example.com"))
    assert r.json().get("mfa_required") is True
