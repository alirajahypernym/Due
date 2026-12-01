from django.core import mail
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.accounts.tokens import make_verify_token

from .conftest import make_user


def test_sign_up_requires_verification_then_signs_in(db):
    c = APIClient()
    r = c.post("/api/v1/auth/sign-up", {"name": "Ana", "email": "Ana@Example.com", "password": "a much better pass"}, format="json")
    assert r.status_code == 201
    assert len(mail.outbox) == 1
    r = c.post("/api/v1/auth/sign-in", {"email": "ana@example.com", "password": "a much better pass"}, format="json")
    assert r.status_code == 403 and r.json()["code"] == "email_unverified"
    user = User.objects.get(email="ana@example.com")
    r = c.post("/api/v1/auth/verify-email", {"token": make_verify_token(user)}, format="json")
    assert r.status_code == 200 and r.json()["is_verified"] is True
    assert c.get("/api/v1/auth/me").status_code == 200


def test_unverified_squatter_cannot_keep_password(db):
    """Legacy issue: an account registered with someone else's email before
    confirmation could end up in their organization."""
    c = APIClient()
    c.post("/api/v1/auth/sign-up", {"name": "Squatter", "email": "v@example.com", "password": "squatter password 1"}, format="json")
    c.post("/api/v1/auth/sign-up", {"name": "Victim", "email": "v@example.com", "password": "victim password 22"}, format="json")
    user = User.objects.get(email="v@example.com")
    assert user.check_password("victim password 22") and not user.check_password("squatter password 1")


def test_wrong_password_is_403_not_401(db):
    make_user(email="a@example.com")
    r = APIClient().post("/api/v1/auth/sign-in", {"email": "a@example.com", "password": "nope nope nope"}, format="json")
    assert r.status_code == 403 and r.json()["code"] == "invalid_credentials"


def test_no_session_is_401(db):
    r = APIClient().get("/api/v1/auth/me")
    assert r.status_code == 401 and r.json()["code"] == "not_authenticated"


def test_sign_up_does_not_reveal_existing_account(db):
    make_user(email="taken@example.com")
    r = APIClient().post("/api/v1/auth/sign-up", {"name": "X", "email": "taken@example.com", "password": "another long pass"}, format="json")
    assert r.status_code == 201 and r.json() == {"ok": True, "verification_sent": True}
