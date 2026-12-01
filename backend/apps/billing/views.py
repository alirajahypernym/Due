"""Billing under /api/v1/billing. Owners and admins only, except the webhook."""

import logging

import stripe
from django.conf import settings
from django.http import HttpResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from rest_framework import serializers
from rest_framework.response import Response as R
from rest_framework.views import APIView

from apps.audit.services import record as audit
from apps.core.exceptions import Conflict, DueError
from apps.orgs.models import Plan
from apps.orgs.permissions import IsOrgManager

from . import gateway, services
from .models import Subscription

log = logging.getLogger(__name__)


def _unavailable():
    return DueError("Online billing isn't set up on this server yet. Contact us to change your plan.", code="billing_unavailable", status_code=503)


def _stripe_failed(exc):
    log.warning("stripe call failed: %s", exc)
    return DueError("Stripe didn't answer. Please try again in a moment.", code="billing_provider_error", status_code=502)


def _sub_dict(s: Subscription | None):
    if not s:
        return None
    return {"plan": s.plan, "interval": s.interval, "status": s.status, "seats": s.seats, "current_period_end": s.current_period_end, "cancel_at_period_end": s.cancel_at_period_end}


class BillingView(APIView):
    permission_classes = [IsOrgManager]
    allow_when_read_only = True  # a lapsed trial must still be able to pay

    def get(self, request):
        org = request.organization
        sub = Subscription.objects.filter(organization=org).first()
        invoices = []
        if gateway.configured() and org.stripe_customer_id and request.query_params.get("invoices") == "1":
            try:
                invoices = [{"id": i["id"], "number": i.get("number"), "status": i.get("status"), "total": i.get("total"), "currency": i.get("currency"),
                             "created": i.get("created"), "url": i.get("hosted_invoice_url")} for i in gateway.invoices(org.stripe_customer_id)]
            except stripe.StripeError as exc:  # the page still loads without them
                log.warning("invoice list failed: %s", exc)
        return R({
            "configured": gateway.configured(),
            "plan": org.plan, "plan_label": Plan(org.plan).label,
            "trial_ends_at": org.trial_ends_at, "trial_days_left": org.trial_days_left, "read_only": org.is_read_only,
            "seats": {"used": org.seats_used, "max": org.max_seats},
            "subscription": _sub_dict(sub), "has_customer": bool(org.stripe_customer_id),
            "plans": services.catalog(), "invoices": invoices,
        })


class CheckoutSerializer(serializers.Serializer):
    plan = serializers.ChoiceField(choices=["TEAMS"])
    interval = serializers.ChoiceField(choices=["month", "year"], default="month")
    seats = serializers.IntegerField(min_value=1, max_value=services.MAX_SEATS, required=False)


class CheckoutView(APIView):
    permission_classes = [IsOrgManager]
    allow_when_read_only = True

    def post(self, request):
        data = CheckoutSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        org = request.organization
        sub = Subscription.objects.filter(organization=org).first()
        if sub and sub.status in services.LIVE:
            raise Conflict("You already have a subscription. Change seats or manage it from billing.", code="already_subscribed")
        price = services.price_for(data.validated_data["plan"], data.validated_data["interval"])
        if not gateway.configured() or not price:
            raise _unavailable()
        seats = max(data.validated_data.get("seats") or 0, org.seats_used, 1)
        try:
            if not org.stripe_customer_id:
                org.stripe_customer_id = gateway.create_customer(name=org.name, email=request.user.email, org_id=org.id)
                org.save(update_fields=["stripe_customer_id", "updated_at"])
            url = gateway.checkout(
                customer=org.stripe_customer_id, price=price, seats=seats, org_id=org.id,
                success_url=f"{settings.FRONTEND_URL}/settings/billing?checkout=success",
                cancel_url=f"{settings.FRONTEND_URL}/settings/billing?checkout=cancelled",
                idempotency_key=f"checkout:{org.id}:{price}:{seats}:{timezone.now():%Y%m%d%H%M}",
            )
        except stripe.StripeError as exc:
            raise _stripe_failed(exc) from exc
        audit(request, "billing.checkout_started", target=("organization", org.id), data={"plan": data.validated_data["plan"], "seats": seats})
        return R({"url": url})


class PortalView(APIView):
    permission_classes = [IsOrgManager]
    allow_when_read_only = True

    def post(self, request):
        org = request.organization
        if not gateway.configured():
            raise _unavailable()
        if not org.stripe_customer_id:
            raise Conflict("Choose a plan first.", code="no_customer")
        try:
            url = gateway.portal(customer=org.stripe_customer_id, return_url=f"{settings.FRONTEND_URL}/settings/billing")
        except stripe.StripeError as exc:
            raise _stripe_failed(exc) from exc
        return R({"url": url})


class SeatsView(APIView):
    permission_classes = [IsOrgManager]

    def put(self, request):
        try:
            seats = int(request.data.get("seats"))
        except (TypeError, ValueError):
            raise serializers.ValidationError({"seats": "Enter a number of seats."}) from None
        org = request.organization
        if seats < max(org.seats_used, 1):
            raise DueError(f"You're using {org.seats_used} seats. Remove members or invitations first.", code="seats_below_usage", status_code=422)
        if seats > services.MAX_SEATS:
            raise DueError(f"For more than {services.MAX_SEATS} seats, talk to us about Enterprise.", code="seats_too_many", status_code=422)
        sub = Subscription.objects.filter(organization=org).first()
        if not sub or sub.status not in services.LIVE:
            raise Conflict("Choose a plan first.", code="no_subscription")
        if not gateway.configured():
            raise _unavailable()
        try:
            updated = gateway.set_seats(sub.stripe_subscription_id, seats)
        except stripe.StripeError as exc:
            raise _stripe_failed(exc) from exc
        from django.db import transaction

        with transaction.atomic():
            services.apply_subscription(updated)
        audit(request, "billing.seats_changed", target=("organization", org.id), data={"from": sub.seats, "to": seats})
        org.refresh_from_db()
        return R({"seats": {"used": org.seats_used, "max": org.max_seats}})


@csrf_exempt
def webhook(request):
    if request.method != "POST":
        return HttpResponse(status=405)
    if not settings.STRIPE_WEBHOOK_SECRET:
        return HttpResponse(status=503)
    try:
        event = gateway.construct_event(request.body, request.headers.get("Stripe-Signature", ""))
    except (ValueError, stripe.SignatureVerificationError):
        return HttpResponse(status=400)
    try:
        services.handle_event(event, gateway.retrieve_subscription)
    except stripe.StripeError:
        log.exception("stripe webhook %s failed", event.get("id"))
        return HttpResponse(status=500)  # Stripe retries; the event isn't marked processed
    return HttpResponse(status=200)
