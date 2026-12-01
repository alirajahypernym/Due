"""Transactional email. Rendered once, sent from a Celery task so a slow mail
server never holds up a request."""

from django.template.loader import render_to_string

from .tasks import send_email


def send_templated(*, to, subject, heading, body, action_label=None, action_url=None, footnote=None):
    ctx = {
        "subject": subject,
        "heading": heading,
        "body": body,
        "action_label": action_label,
        "action_url": action_url,
        "footnote": footnote,
    }
    html = render_to_string("email/base.html", ctx)
    text = render_to_string("email/base.txt", ctx)
    send_email.delay(to=[to] if isinstance(to, str) else list(to), subject=subject, text=text, html=html)
