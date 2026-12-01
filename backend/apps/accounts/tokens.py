"""Signed, expiring tokens for email links. Nothing is stored server-side;
a password reset token also dies as soon as the password changes."""

from django.conf import settings
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core import signing

from .models import User

_VERIFY_SALT = "due.accounts.verify-email"


def make_verify_token(user: User) -> str:
    return signing.dumps({"u": user.id, "e": user.email}, salt=_VERIFY_SALT)


def read_verify_token(token: str) -> User | None:
    try:
        data = signing.loads(token, salt=_VERIFY_SALT, max_age=settings.EMAIL_VERIFICATION_TTL)
    except signing.BadSignature:
        return None
    user = User.objects.filter(id=data.get("u"), email=data.get("e")).first()
    return user


password_reset = PasswordResetTokenGenerator()


def make_reset_token(user: User) -> str:
    return f"{user.id}.{password_reset.make_token(user)}"


def read_reset_token(token: str) -> User | None:
    uid, _, tok = token.partition(".")
    user = User.objects.filter(id=uid).first()
    if user and password_reset.check_token(user, tok):
        return user
    return None
