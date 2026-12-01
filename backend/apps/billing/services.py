"""Turning Stripe's view of a subscription into the organization's plan.

Fixes from legacy: the price and seat count are decided here, never by the
browser; a webhook delivered twice is applied once, and an older event never
overwrites a newer one; cancellation downgrades the organization (it becomes
read-only, data intact) and never hands out a fresh trial."""

import datetime
import logging

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.audit.services import record as audit
from apps.notifications.services import notify
from apps.orgs.models import MANAGER_ROLES, Membership, Organization, Plan

from .models import StripeEvent, Subscription

log = logging.getLogger(__name__)
LIVE = ("active", "trialing", "past_due")
MAX_SEATS = 500


def price_for(plan: str, interval: str) -> str | None:
    return (settings.BILLING_PRICES.get(plan, {}).get(interval) or {}).get("price") or None


def plan_of_price(price_id: str) -> tuple[str, str] | None:
    for plan, intervals in settings.BILLING_PRICES.items():
        for interval, row in intervals.items():
            if row.get("price") and row["price"] == price_id:
                return plan, interval
    return None


def catalog() -> list[dict]:
    teams = settings.BILLING_PRICES["TEAMS"]
    return [
        {
            "id": "TEAMS", "name": "Teams", "self_serve": True, "currency": settings.BILLING_CURRENCY,
            "prices": {k: {"amount": v["amount"], "available": bool(v["price"])} for k, v in teams.items()},
            "per": "seat",
            "features": ["Unlimited projects and data rooms", "Custom review and report templates", "Question bank and key issues",
                         "Requests, vendors and questionnaires", "PDF and Word reports", "Clients and vendors join free"],
        },
        {
            "id": "ENTERPRISE", "name": "Enterprise", "self_serve": False, "contact": settings.SALES_EMAIL,
            "features": ["Everything in Teams", "SSO and audit exports", "Data residency and custom retention", "A named success manager"],
        },
    ]


def _ts(v):
    return datetime.datetime.fromtimestamp(v, tz=datetime.UTC) if v else None


def _downgrade(org: Organization):
    org.plan = Plan.TRIAL
    now = timezone.now()
    org.trial_ends_at = min(org.trial_ends_at, now) if org.trial_ends_at else now
    org.save(update_fields=["plan", "trial_ends_at", "updated_at"])


def apply_subscription(sub: dict, event_at: datetime.datetime | None = None):
    """Mirror one Stripe subscription onto its organization."""
    org_id = (sub.get("metadata") or {}).get("org_id")
    org = Organization.objects.select_for_update().filter(id=org_id).first() if org_id else None
    if org is None:
        log.warning("stripe subscription %s names no known organization", sub.get("id"))
        return
    if org.stripe_customer_id and sub.get("customer") != org.stripe_customer_id:
        log.warning("stripe subscription %s customer doesn't match organization %s", sub.get("id"), org.id)
        return
    items = (sub.get("items") or {}).get("data") or []
    price = items[0]["price"]["id"] if items else ""
    known = plan_of_price(price)
    if known is None:
        log.warning("stripe subscription %s has unknown price %s", sub.get("id"), price)
        return
    plan, interval = known
    row = Subscription.objects.filter(organization=org).first()
    if row and event_at and row.last_event_at and event_at < row.last_event_at:
        return  # an older event arriving late
    if row and row.stripe_subscription_id != sub["id"] and row.status in LIVE and sub.get("status") not in LIVE:
        return  # an old, ended subscription; the live one wins
    row = row or Subscription(organization=org)
    row.stripe_subscription_id = sub["id"]
    row.plan, row.interval = plan, interval
    row.status = sub.get("status") or ""
    row.seats = int(items[0].get("quantity") or 1) if items else 1
    period_end = sub.get("current_period_end") or (items[0].get("current_period_end") if items else None)
    row.current_period_end = _ts(period_end)
    row.cancel_at_period_end = bool(sub.get("cancel_at_period_end"))
    row.last_event_at = event_at or row.last_event_at
    row.save()
    if not org.stripe_customer_id and sub.get("customer"):
        org.stripe_customer_id = sub["customer"]
    if row.status in LIVE:
        org.plan, org.max_seats = plan, row.seats
        org.save(update_fields=["plan", "max_seats", "stripe_customer_id", "updated_at"])
    else:
        org.save(update_fields=["stripe_customer_id", "updated_at"])
        _downgrade(org)


def handle_event(event: dict, fetch_subscription) -> bool:
    """Apply an event once. Answers False if it was already applied."""
    with transaction.atomic():
        row, created = StripeEvent.objects.select_for_update().get_or_create(id=event["id"], defaults={"type": event["type"]})
        if row.processed_at:
            return False
        at = _ts(event.get("created"))
        obj = (event.get("data") or {}).get("object") or {}
        t = event["type"]
        if t == "checkout.session.completed" and obj.get("subscription"):
            apply_subscription(fetch_subscription(obj["subscription"]), at)
        elif t in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
            if t == "customer.subscription.deleted":
                obj = {**obj, "status": "canceled"}
            apply_subscription(obj, at)
        elif t == "invoice.payment_failed":
            org = Organization.objects.filter(stripe_customer_id=obj.get("customer")).first()
            if org:
                owners = Membership.objects.filter(organization=org, role__in=MANAGER_ROLES).values_list("user_id", flat=True)
                notify(owners, actor=None, organization=org, kind="billing.payment_failed",
                       title="A payment for your Due subscription failed",
                       body="Update the card on file to keep your plan. Stripe will retry the payment.",
                       url="/settings/billing", action_label="Update payment")
        if t.startswith("customer.subscription") or t == "checkout.session.completed":
            org_id = ((obj.get("metadata") or {}).get("org_id")) or obj.get("client_reference_id")
            audit(None, f"billing.{t}", organization_id=org_id, target=("stripe", obj.get("id") or ""), data={"status": obj.get("status")})
        row.processed_at = timezone.now()
        row.save(update_fields=["processed_at"])
    return True
