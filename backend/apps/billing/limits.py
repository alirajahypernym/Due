"""What a trial can't do. Legacy asked trial organizations to pick a plan before
downloading a report or adding a key issue to the library; the same two stay
behind a plan here, and the server enforces it (legacy only hid the buttons)."""

from apps.core.exceptions import DueError
from apps.orgs.models import Plan


def require_plan(org, what: str):
    from django.conf import settings

    # A hosted demo without Stripe (the free Render set-up) can't take payment, so
    # it lets trials use paid features rather than show a plan picker that can't work.
    if not settings.ENFORCE_PAID_FEATURES:
        return
    if org.plan == Plan.TRIAL:
        raise DueError(f"{what} is part of a paid plan. Choose a plan to continue.", code="plan_required", status_code=402)
