"""Billing: server-priced checkout, idempotent webhooks, downgrade on cancel
(legacy N1, N2 and the billing security findings)."""

import hashlib
import hmac
import json
import time
from unittest import mock

import pytest
from django.utils import timezone

from apps.billing.models import StripeEvent, Subscription
from apps.orgs.models import Membership, Plan, Role

from .conftest import client_for, make_user

B = "/api/v1/billing"
SECRET = "whsec_test"


@pytest.fixture
def stripe_on(settings):
    settings.STRIPE_SECRET_KEY = "sk_test_x"
    settings.STRIPE_WEBHOOK_SECRET = SECRET
    settings.BILLING_PRICES = {"TEAMS": {"month": {"price": "price_month", "amount": 4900}, "year": {"price": "price_year", "amount": 49000}}}
    return settings


def signed(client, event: dict):
    payload = json.dumps(event)
    ts = int(time.time())
    sig = hmac.new(SECRET.encode(), f"{ts}.{payload}".encode(), hashlib.sha256).hexdigest()
    return client.post(f"{B}/webhook", data=payload, content_type="application/json", HTTP_STRIPE_SIGNATURE=f"t={ts},v1={sig}")


def sub(org, status="active", seats=5, price="price_month", sid="sub_1", customer="cus_1"):
    return {"id": sid, "object": "subscription", "customer": customer, "status": status, "cancel_at_period_end": False,
            "metadata": {"org_id": org.id}, "current_period_end": int(time.time()) + 86400 * 30,
            "items": {"data": [{"price": {"id": price}, "quantity": seats}]}}


def event(eid, type_, obj, created=None):
    return {"id": eid, "type": type_, "created": created or int(time.time()), "data": {"object": obj}}


def test_page_never_errors_and_lists_plans(owner_client, org):
    r = owner_client.get(B)
    assert r.status_code == 200
    body = r.json()
    assert body["plan"] == "TRIAL" and body["configured"] is False and body["subscription"] is None
    assert [p["id"] for p in body["plans"]] == ["TEAMS", "ENTERPRISE"]
    assert owner_client.post(f"{B}/checkout", {"plan": "TEAMS"}, format="json").json()["code"] == "billing_unavailable"


def test_only_owners_and_admins(org):
    m = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=m, role=Role.MEMBER)
    assert client_for(m).get(B).status_code == 403


def test_checkout_is_priced_on_the_server(owner_client, org, stripe_on):
    org.memberships.model.objects.create(organization=org, user=make_user(email="a@example.com"), role=Role.MEMBER)
    with mock.patch("apps.billing.gateway.create_customer", return_value="cus_1"), mock.patch("apps.billing.gateway.checkout", return_value="https://checkout.example/x") as co:
        r = owner_client.post(f"{B}/checkout", {"plan": "TEAMS", "interval": "year", "seats": 1, "price": "price_free"}, format="json")
    assert r.json()["url"] == "https://checkout.example/x"
    kw = co.call_args.kwargs
    assert kw["price"] == "price_year" and kw["seats"] == 2  # never below seats in use, never the client's price
    org.refresh_from_db()
    assert org.stripe_customer_id == "cus_1"


def test_webhook_signature_idempotency_order_and_downgrade(client, org, stripe_on):
    org.stripe_customer_id = "cus_1"
    org.save()
    assert client.post(f"{B}/webhook", data="{}", content_type="application/json", HTTP_STRIPE_SIGNATURE="t=1,v1=bad").status_code == 400

    now = int(time.time())
    assert signed(client, event("evt_1", "customer.subscription.created", sub(org), now)).status_code == 200
    org.refresh_from_db()
    assert org.plan == Plan.TEAMS and org.max_seats == 5 and not org.is_read_only

    # The same event again changes nothing.
    Subscription.objects.filter(organization=org).update(seats=7)
    signed(client, event("evt_1", "customer.subscription.created", sub(org, seats=5), now))
    assert Subscription.objects.get(organization=org).seats == 7
    assert StripeEvent.objects.filter(id="evt_1").count() == 1

    # An older event arriving late is ignored.
    signed(client, event("evt_old", "customer.subscription.updated", sub(org, seats=2), now - 60))
    assert Subscription.objects.get(organization=org).seats == 7

    # A subscription for another customer can't be pinned on this organization.
    signed(client, event("evt_x", "customer.subscription.updated", sub(org, seats=50, customer="cus_evil"), now + 1))
    org.refresh_from_db()
    assert org.max_seats == 5

    # Cancellation downgrades: read-only, data intact, no fresh trial.
    signed(client, event("evt_2", "customer.subscription.deleted", sub(org), now + 2))
    org.refresh_from_db()
    assert org.plan == Plan.TRIAL and org.is_read_only and org.trial_ends_at <= timezone.now()
    assert Subscription.objects.get(organization=org).status == "canceled"


def test_unknown_price_is_ignored(client, org, stripe_on):
    signed(client, event("evt_p", "customer.subscription.created", sub(org, price="price_unknown")))
    org.refresh_from_db()
    assert org.plan == Plan.TRIAL and not Subscription.objects.exists()


def test_seats_change_respects_usage(owner_client, org, stripe_on):
    Subscription.objects.create(organization=org, stripe_subscription_id="sub_1", plan="TEAMS", status="active", seats=3)
    assert owner_client.put(f"{B}/seats", {"seats": 0}, format="json").json()["code"] == "seats_below_usage"
    with mock.patch("apps.billing.gateway.set_seats", return_value=sub(org, seats=4, customer="")) as s:
        r = owner_client.put(f"{B}/seats", {"seats": 4}, format="json")
    assert r.status_code == 200 and r.json()["seats"]["max"] == 4 and s.call_args.args == ("sub_1", 4)
