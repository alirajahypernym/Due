"""Fill in migrated organizations' subscriptions from Stripe. Legacy kept
only the subscription id; Stripe is the source of truth for the rest."""

import stripe

from apps.billing import gateway
from apps.billing.models import Subscription
from apps.billing.services import plan_of_price
from apps.orgs.models import Organization


def sync(rows, report):
    if not gateway.configured():
        report.flag("stripe", "STRIPE_SECRET_KEY isn't set; subscriptions were not read")
        return
    for o in rows("SELECT id, subscription_id FROM organizations WHERE subscription_id IS NOT NULL AND subscription_id <> ''"):
        org = Organization.all_objects.filter(id=o["id"]).first()
        if not org or Subscription.objects.filter(organization=org).exists():
            continue
        try:
            sub = gateway.retrieve_subscription(o["subscription_id"])
        except stripe.StripeError as exc:
            report.flag("stripe", f"organization {org.id}: {exc.user_message or exc.__class__.__name__}")
            continue
        items = (sub.get("items") or {}).get("data") or []
        known = plan_of_price(items[0]["price"]["id"]) if items else None
        if not known:
            report.flag("stripe", f"organization {org.id}: price {items[0]['price']['id'] if items else '?'} isn't in BILLING_PRICES")
            continue
        sub.setdefault("metadata", {})["org_id"] = org.id
        from apps.billing.services import apply_subscription

        apply_subscription(sub)
        report.add("stripe", "synced")
