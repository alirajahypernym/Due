"""Two-step sign-in, recovery codes, re-authentication, sessions, the admin
lock and the append-only audit trail."""

import time

import pyotp
import pytest
from django.db import transaction
from django.db.utils import ProgrammingError
from rest_framework.test import APIClient

from apps.accounts.models import UserSession
from apps.accounts.tokens import make_reset_token
from apps.audit.models import AppendOnly, AuditEvent

from .conftest import make_user

PW = "correct horse battery"


def sign_in(c, email="owner@example.com", pw=PW):
    return c.post("/api/v1/auth/sign-in", {"email": email, "password": pw}, format="json")


def with_totp(user):
    c = APIClient()
    assert sign_in(c, user.email).status_code == 200
    setup = c.post("/api/v1/auth/me/totp").json()
    assert setup["uri"].startswith("otpauth://totp/Due:") and setup["qr"].startswith("data:image/svg+xml")
    totp = pyotp.TOTP(setup["secret"])
    assert c.post("/api/v1/auth/me/totp/confirm", {"code": "000000"}, format="json").json()["code"] == "invalid_code"
    codes = c.post("/api/v1/auth/me/totp/confirm", {"code": totp.now()}, format="json").json()["recovery_codes"]
    assert len(codes) == 10
    return c, totp, codes


def test_sign_in_asks_for_the_second_factor(owner):
    _, totp, _ = with_totp(owner)
    c = APIClient()
    r = sign_in(c)
    assert r.json() == {"mfa_required": True, "methods": ["totp", "recovery"]}
    assert c.get("/api/v1/auth/me").status_code == 401  # not signed in yet
    assert c.post("/api/v1/auth/sign-in/mfa", {"code": "123456"}, format="json").json()["code"] == "invalid_code"
    ok = c.post("/api/v1/auth/sign-in/mfa", {"code": totp.at(time.time() + 30)}, format="json")
    assert ok.status_code == 200 and ok.json()["email"] == owner.email
    # The same code can't be used twice.
    c2 = APIClient()
    sign_in(c2)
    assert c2.post("/api/v1/auth/sign-in/mfa", {"code": totp.at(time.time() + 30)}, format="json").json()["code"] == "invalid_code"


def test_wrong_codes_end_only_that_attempt(owner):
    _, totp, _ = with_totp(owner)
    attacker = APIClient()
    sign_in(attacker)
    for _ in range(4):
        assert attacker.post("/api/v1/auth/sign-in/mfa", {"code": "111111"}, format="json").json()["code"] == "invalid_code"
    assert attacker.post("/api/v1/auth/sign-in/mfa", {"code": "111111"}, format="json").json()["code"] == "mfa_expired"
    assert attacker.post("/api/v1/auth/sign-in/mfa", {"code": totp.at(time.time() + 30)}, format="json").json()["code"] == "mfa_expired"
    # The owner, in their own browser, is not locked out.
    me = APIClient()
    sign_in(me)
    assert me.post("/api/v1/auth/sign-in/mfa", {"code": totp.at(time.time() + 30)}, format="json").status_code == 200


def test_recovery_code_works_once(owner):
    _, _, codes = with_totp(owner)
    a = APIClient()
    sign_in(a)
    assert a.post("/api/v1/auth/sign-in/mfa", {"recovery_code": codes[0].upper()}, format="json").status_code == 200
    b = APIClient()
    sign_in(b)
    assert b.post("/api/v1/auth/sign-in/mfa", {"recovery_code": codes[0]}, format="json").json()["code"] == "invalid_code"


def test_password_reset_still_needs_the_second_factor(owner):
    with_totp(owner)
    owner.refresh_from_db()  # the token covers last_login, which signing in changed
    c = APIClient()
    r = c.post("/api/v1/auth/password/reset", {"token": make_reset_token(owner), "password": "a new long passphrase"}, format="json")
    assert r.json()["mfa_required"] is True
    assert c.get("/api/v1/auth/me").status_code == 401


def test_sensitive_changes_need_a_recent_confirmation(owner):
    c, totp, _ = with_totp(owner)
    s = c.session
    s["auth_at"] = time.time() - 3600
    s.save()
    assert c.delete("/api/v1/auth/me/totp").json()["code"] == "reauth_required"
    assert c.post("/api/v1/auth/reauth", {"password": "wrong"}, format="json").status_code == 403
    assert c.post("/api/v1/auth/reauth", {"password": PW}, format="json").status_code == 200
    assert c.delete("/api/v1/auth/me/totp").status_code == 204
    assert sign_in(APIClient()).json()["email"] == owner.email  # back to password only


def test_sessions_list_and_sign_out_elsewhere(owner):
    phone, laptop = APIClient(), APIClient()
    sign_in(phone)
    sign_in(laptop, )
    phone.get("/api/v1/auth/me", HTTP_USER_AGENT="Phone")
    laptop.get("/api/v1/auth/me", HTTP_USER_AGENT="Laptop")
    sessions = laptop.get("/api/v1/auth/me/security").json()["sessions"]
    assert len(sessions) == 2 and sum(s["current"] for s in sessions) == 1
    assert "session_key" not in sessions[0]
    current = next(s for s in sessions if s["current"])
    assert laptop.delete(f"/api/v1/auth/me/sessions/{current['id']}").json()["code"] == "current_session"
    assert laptop.post("/api/v1/auth/me/sessions/others").json()["revoked"] == 1
    assert phone.get("/api/v1/auth/me").status_code == 401
    assert laptop.get("/api/v1/auth/me").status_code == 200
    assert UserSession.objects.filter(user=owner).count() == 1


def test_passkey_options_and_unknown_credential(owner):
    c = APIClient()
    sign_in(c)
    opts = c.post("/api/v1/auth/me/passkeys/options").json()
    assert opts["rp"]["id"] == "localhost" and opts["challenge"] and opts["authenticatorSelection"]["residentKey"] == "required"
    anon = APIClient()
    assert anon.post("/api/v1/auth/sign-in/passkey/options").json()["rpId"] == "localhost"
    r = anon.post("/api/v1/auth/sign-in/passkey", {"credential": {"id": "nope", "rawId": "nope", "type": "public-key", "response": {}}}, format="json")
    assert r.json()["code"] == "passkey_failed"


def test_admin_needs_an_authenticator_code(db, client):
    staff = make_user(email="ops@example.com")
    staff.is_staff = staff.is_superuser = True
    staff.save()
    r = client.post("/admin/login/?next=/admin/", {"username": staff.email, "password": PW, "code": "123456"})
    assert r.status_code == 200 and "authenticator app" in r.content.decode()
    _, totp, _ = with_totp(staff)
    client.post("/admin/login/?next=/admin/", {"username": staff.email, "password": PW, "code": totp.at(time.time() + 30)})
    assert client.get("/admin/").status_code == 200
    # A plain app session isn't enough.
    app = APIClient()
    sign_in(app, staff.email)
    app.post("/api/v1/auth/sign-in/mfa", {"code": totp.at(time.time() + 60)}, format="json")
    assert app.get("/admin/").status_code == 302


def test_audit_trail_is_append_only(owner_client, owner):
    owner_client.put("/api/v1/orgs/members/" + owner.id, {"role": "OWNER"}, format="json")
    ev = AuditEvent.objects.create(action="test.event", actor=owner, actor_email=owner.email)
    ev.action = "changed"
    with pytest.raises(AppendOnly):
        ev.save()
    with pytest.raises(AppendOnly):
        ev.delete()
    with pytest.raises(ProgrammingError), transaction.atomic():
        AuditEvent.objects.filter(pk=ev.pk).update(action="changed")
    with pytest.raises(ProgrammingError), transaction.atomic():
        AuditEvent.objects.filter(pk=ev.pk).delete()
    assert AuditEvent.objects.filter(action="org.member_role_changed", actor=owner).exists()


def test_sign_ins_are_audited(owner):
    sign_in(APIClient())
    sign_in(APIClient(), pw="wrong password here")
    actions = list(AuditEvent.objects.values_list("action", flat=True))
    assert "auth.signed_in" in actions and "auth.sign_in_failed" in actions


def test_forwarded_address_can_not_be_forged(settings, rf):
    from apps.audit.services import client_ip

    settings.TRUSTED_PROXY_COUNT = 1
    req = rf.get("/", HTTP_X_FORWARDED_FOR="10.0.0.1, 203.0.113.9", REMOTE_ADDR="172.16.0.5")
    assert client_ip(req) == "203.0.113.9"  # the hop the load balancer added, not the one the client sent
    settings.TRUSTED_PROXY_COUNT = 0
    assert client_ip(req) == "172.16.0.5"


def test_admin_is_hidden_outside_allowed_networks(settings, client, db):
    from apps.audit.adminsite import AdminNetworkMiddleware

    settings.ADMIN_ALLOWED_NETWORKS = ["10.20.0.0/16"]
    settings.TRUSTED_PROXY_COUNT = 1
    mw = AdminNetworkMiddleware(lambda r: "ok")
    from django.http import Http404
    from django.test import RequestFactory

    rf = RequestFactory()
    with pytest.raises(Http404):
        mw(rf.get("/admin/", HTTP_X_FORWARDED_FOR="10.20.1.1, 198.51.100.7"))  # spoofed left hop
    assert mw(rf.get("/admin/", HTTP_X_FORWARDED_FOR="198.51.100.7, 10.20.1.1")) == "ok"
    assert mw(rf.get("/api/v1/healthz", HTTP_X_FORWARDED_FOR="198.51.100.7")) == "ok"


def test_admin_sign_in_is_rate_limited(db, client):
    """The admin login had no limit; now ten tries per 15 minutes per address and per account."""
    codes = [client.post("/admin/login/", {"username": "ops@example.com", "password": "wrong", "code": "000000"}).status_code for _ in range(11)]
    assert codes[:10] == [200] * 10 and codes[-1] == 429
    assert AuditEvent.objects.filter(action="admin.sign_in_throttled").exists()
    # A different address can't keep guessing the same account either.
    other = client.post("/admin/login/", {"username": "OPS@example.com", "password": "wrong", "code": "000000"}, REMOTE_ADDR="10.9.9.9")
    assert other.status_code == 429
