from celery import shared_task
from django.core.mail import EmailMultiAlternatives


@shared_task(autoretry_for=(Exception,), retry_backoff=True, max_retries=5)
def send_email(to, subject, text, html):
    msg = EmailMultiAlternatives(subject=subject, body=text, to=to)
    msg.attach_alternative(html, "text/html")
    msg.send()
