from django.conf import settings

from apps.core.mail import send_templated

from .tokens import make_reset_token, make_verify_token


def send_verification(user):
    link = f"{settings.FRONTEND_URL}/verify-email?token={make_verify_token(user)}"
    send_templated(
        to=user.email,
        subject="Confirm your email for Due",
        heading="Confirm your email",
        body=f"Hi {user.name.split()[0] if user.name else 'there'}, confirm this address to finish setting up your Due account.",
        action_label="Confirm email",
        action_url=link,
        footnote="This link expires in 3 days. If you didn't create a Due account, you can ignore this email.",
    )


def send_password_reset(user):
    link = f"{settings.FRONTEND_URL}/reset-password?token={make_reset_token(user)}"
    send_templated(
        to=user.email,
        subject="Reset your Due password",
        heading="Reset your password",
        body="Someone asked to reset the password for this Due account. If it was you, choose a new one below.",
        action_label="Choose a new password",
        action_url=link,
        footnote="The link works once and expires in 3 days. If you didn't ask for this, your password stays as it is.",
    )
