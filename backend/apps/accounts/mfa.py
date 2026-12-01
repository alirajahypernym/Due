"""Second factors: authenticator codes (TOTP), recovery codes and passkeys
(WebAuthn), plus the "sign in pending a second factor" state.

Fixes from legacy: every sign-in path (password, email link, password reset)
asks for the second factor; wrong codes only end the attempt they belong to,
never lock the owner out; a TOTP code works once; recovery codes are the
support path for a lost device."""

import base64
import hashlib
import hmac
import secrets
import time
from urllib.parse import urlparse

import pyotp
import segno
from cryptography.fernet import Fernet
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import Passkey, RecoveryCode, TotpDevice, User

PENDING = "mfa_pending"
PENDING_TTL = 300
PENDING_TRIES = 5
REAUTH_KEY = "auth_at"
REAUTH_TTL = 600
ISSUER = "Due"


def _fernet() -> Fernet:
    key = hashlib.sha256(("totp:" + settings.SECRET_KEY).encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def has_mfa(user: User) -> bool:
    return TotpDevice.objects.filter(user=user, confirmed_at__isnull=False).exists() or Passkey.objects.filter(user=user).exists()


def methods(user: User) -> list[str]:
    out = []
    if TotpDevice.objects.filter(user=user, confirmed_at__isnull=False).exists():
        out.append("totp")
    if Passkey.objects.filter(user=user).exists():
        out.append("passkey")
    if RecoveryCode.objects.filter(user=user, used_at__isnull=True).exists():
        out.append("recovery")
    return out


# -- pending sign-in -----------------------------------------------------------------


def begin_pending(request, user: User):
    request.session.cycle_key()
    request.session[PENDING] = {"uid": user.id, "at": time.time(), "tries": 0}


def pending_user(request) -> User | None:
    p = request.session.get(PENDING)
    if not p or time.time() - p.get("at", 0) > PENDING_TTL or p.get("tries", 0) >= PENDING_TRIES:
        return None
    return User.objects.filter(id=p["uid"], is_active=True).first()


def count_failure(request) -> int:
    p = request.session.get(PENDING) or {}
    p["tries"] = p.get("tries", 0) + 1
    request.session[PENDING] = p
    return PENDING_TRIES - p["tries"]


def clear_pending(request):
    request.session.pop(PENDING, None)


def mark_authenticated(request):
    request.session[REAUTH_KEY] = time.time()


def recently_authenticated(request) -> bool:
    return time.time() - request.session.get(REAUTH_KEY, 0) < REAUTH_TTL


# -- TOTP ----------------------------------------------------------------------------


def start_totp(user: User) -> dict:
    secret = pyotp.random_base32()
    TotpDevice.objects.update_or_create(user=user, defaults={"secret_encrypted": _fernet().encrypt(secret.encode()).decode(), "confirmed_at": None, "last_step": 0})
    uri = pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name=ISSUER)
    qr = segno.make(uri, error="m")
    return {"secret": secret, "uri": uri, "qr": qr.svg_data_uri(scale=5, dark="#141a33", border=2)}


def verify_totp(user: User, code: str, confirmed=True) -> bool:
    code = "".join(ch for ch in (code or "") if ch.isdigit())
    if len(code) != 6:
        return False
    with transaction.atomic():
        dev = TotpDevice.objects.select_for_update().filter(user=user).first()
        if not dev or (confirmed and not dev.confirmed_at):
            return False
        totp = pyotp.TOTP(_fernet().decrypt(dev.secret_encrypted.encode()).decode())
        now_step = int(time.time()) // 30
        for step in (now_step - 1, now_step, now_step + 1):
            if step > dev.last_step and hmac.compare_digest(totp.at(step * 30), code):
                dev.last_step = step
                if not dev.confirmed_at:
                    dev.confirmed_at = timezone.now()
                dev.save(update_fields=["last_step", "confirmed_at"])
                return True
    return False


# -- recovery codes ------------------------------------------------------------------


def _hash(code: str) -> str:
    norm = "".join(ch for ch in code.lower() if ch.isalnum())
    return hmac.new(settings.SECRET_KEY.encode(), norm.encode(), hashlib.sha256).hexdigest()


def new_recovery_codes(user: User, n=10) -> list[str]:
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    codes = ["-".join("".join(secrets.choice(alphabet) for _ in range(5)) for _ in range(2)) for _ in range(n)]
    with transaction.atomic():
        RecoveryCode.objects.filter(user=user).delete()
        RecoveryCode.objects.bulk_create([RecoveryCode(user=user, code_hash=_hash(c)) for c in codes])
    return codes


def use_recovery_code(user: User, code: str) -> bool:
    with transaction.atomic():
        row = RecoveryCode.objects.select_for_update().filter(user=user, code_hash=_hash(code or ""), used_at__isnull=True).first()
        if not row:
            return False
        row.used_at = timezone.now()
        row.save(update_fields=["used_at"])
    return True


# -- passkeys --------------------------------------------------------------------------


def rp_id() -> str:
    return getattr(settings, "WEBAUTHN_RP_ID", None) or urlparse(settings.FRONTEND_URL).hostname or "localhost"


def origin() -> str:
    u = urlparse(settings.FRONTEND_URL)
    return f"{u.scheme}://{u.netloc}"
