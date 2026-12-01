"""Every call to Stripe goes through here (and tests replace it)."""

import stripe
from django.conf import settings


class NotConfigured(Exception):
    pass


def configured() -> bool:
    return bool(settings.STRIPE_SECRET_KEY)


def _client() -> stripe.StripeClient:
    if not configured():
        raise NotConfigured
    return stripe.StripeClient(settings.STRIPE_SECRET_KEY, max_network_retries=2)


def _d(obj) -> dict:
    return obj.to_dict() if hasattr(obj, "to_dict") else dict(obj)


def create_customer(*, name: str, email: str, org_id: str) -> str:
    return _client().v1.customers.create(params={"name": name, "email": email, "metadata": {"org_id": org_id}}).id


def checkout(*, customer: str, price: str, seats: int, org_id: str, success_url: str, cancel_url: str, idempotency_key: str) -> str:
    s = _client().v1.checkout.sessions.create(
        params={
            "mode": "subscription", "customer": customer, "client_reference_id": org_id,
            "line_items": [{"price": price, "quantity": seats}],
            "subscription_data": {"metadata": {"org_id": org_id}},
            "metadata": {"org_id": org_id}, "allow_promotion_codes": True,
            "success_url": success_url, "cancel_url": cancel_url,
        },
        options={"idempotency_key": idempotency_key},
    )
    return s.url


def portal(*, customer: str, return_url: str) -> str:
    return _client().v1.billing_portal.sessions.create(params={"customer": customer, "return_url": return_url}).url


def retrieve_subscription(sub_id: str) -> dict:
    return _d(_client().v1.subscriptions.retrieve(sub_id))


def set_seats(sub_id: str, seats: int) -> dict:
    c = _client()
    sub = c.v1.subscriptions.retrieve(sub_id)
    item = sub["items"]["data"][0]["id"]
    return _d(c.v1.subscriptions.update(sub_id, params={"items": [{"id": item, "quantity": seats}], "proration_behavior": "create_prorations"}))


def invoices(customer: str) -> list[dict]:
    rows = _client().v1.invoices.list(params={"customer": customer, "limit": 12})
    return [_d(i) for i in rows.data]


def construct_event(payload: bytes, signature: str) -> dict:
    """Verifies the signature (and its timestamp) or raises."""
    event = stripe.Webhook.construct_event(payload, signature, settings.STRIPE_WEBHOOK_SECRET)
    return _d(event)
