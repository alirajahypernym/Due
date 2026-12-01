"""Regression tests for legacy defects not pinned elsewhere (docs/04-qa-pass.md)."""

import pytest
from django.urls import path
from rest_framework.test import APIClient
from rest_framework.views import APIView

from apps.orgs.models import Membership, Role
from apps.projects.models import Team, TeamMember

from .conftest import client_for, make_user


def test_sign_in_is_rate_limited(db, settings):
    """Legacy had no auth rate limit."""
    c = APIClient()
    codes = [c.post("/api/v1/auth/sign-in", {"email": "x@example.com", "password": "nope nope nope"}, format="json").status_code for _ in range(12)]
    assert codes[:10] == [403] * 10 and codes[-1] == 429


class Boom(APIView):
    authentication_classes = []
    permission_classes = []

    def get(self, request):
        raise RuntimeError("password=hunter2 at db.internal:5432")


urlpatterns = [path("boom", Boom.as_view())]


@pytest.mark.urls("tests.test_qa_regressions")
def test_internal_errors_never_reach_the_client(db):
    """Legacy showed internal error messages to clients."""
    r = APIClient(raise_request_exception=False).get("/boom")
    assert r.status_code == 500
    assert r.json() == {"code": "internal_error", "message": "Something went wrong on our side. Please try again."}


def test_assigning_templates_needs_project_management(owner_client, org):
    """Legacy /assign-templates-to-project had no authentication at all."""
    project = owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()
    url = f"/api/v1/projects/{project['id']}/templates"
    assert APIClient().put(url, {"template_ids": []}, format="json").status_code == 401
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    team = Team.objects.create(project_id=project["id"], name="Reviewers", side="BUY")
    TeamMember.objects.create(team=team, user=member)
    assert client_for(member).put(url, {"template_ids": []}, format="json").status_code == 403
    outsider = make_user(email="o@example.com")
    from apps.orgs.services import create_organization

    create_organization(user=outsider, name="Other")
    assert client_for(outsider).put(url, {"template_ids": []}, format="json").status_code == 404


def test_security_headers_are_sent(client, db):
    """Legacy sent no security headers."""
    r = client.get("/api/v1/auth/csrf")
    assert r["X-Content-Type-Options"] == "nosniff" and r["X-Frame-Options"] == "DENY"
    assert r["Referrer-Policy"] == "strict-origin-when-cross-origin"
