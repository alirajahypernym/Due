"""An organization's Stripe subscription, mirrored from Stripe's webhooks,
and the events already applied (so a retried webhook is a no-op)."""

from django.db import models
from django.utils import timezone


class Subscription(models.Model):
    organization = models.OneToOneField("orgs.Organization", on_delete=models.CASCADE, primary_key=True, related_name="subscription")
    stripe_subscription_id = models.CharField(max_length=255, unique=True)
    plan = models.CharField(max_length=16)
    interval = models.CharField(max_length=8, default="month")
    status = models.CharField(max_length=24)  # Stripe's: active, trialing, past_due, canceled, unpaid, incomplete…
    seats = models.PositiveIntegerField(default=1)
    current_period_end = models.DateTimeField(null=True, blank=True)
    cancel_at_period_end = models.BooleanField(default=False)
    last_event_at = models.DateTimeField(null=True, blank=True)  # newest Stripe event applied; older ones are ignored
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "billing_subscriptions"


class StripeEvent(models.Model):
    id = models.CharField(max_length=255, primary_key=True)  # Stripe's event id
    type = models.CharField(max_length=80)
    received_at = models.DateTimeField(default=timezone.now)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "billing_stripe_events"
