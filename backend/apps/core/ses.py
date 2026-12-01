"""Sends email through Amazon SES with the task's IAM role, so production
holds no SMTP password or long-lived key (a legacy finding)."""

import boto3
from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend


class SESEmailBackend(BaseEmailBackend):
    def __init__(self, fail_silently=False, **kwargs):
        super().__init__(fail_silently=fail_silently)
        self.client = boto3.client("sesv2", region_name=settings.AWS_REGION)

    def send_messages(self, email_messages):
        sent = 0
        for m in email_messages:
            try:
                self.client.send_email(
                    FromEmailAddress=m.from_email or settings.DEFAULT_FROM_EMAIL,
                    Destination={"ToAddresses": list(m.to), "CcAddresses": list(m.cc), "BccAddresses": list(m.bcc)},
                    Content={"Raw": {"Data": m.message().as_bytes()}},
                    **({"ConfigurationSetName": settings.SES_CONFIGURATION_SET} if settings.SES_CONFIGURATION_SET else {}),
                )
                sent += 1
            except Exception:
                if not self.fail_silently:
                    raise
        return sent
