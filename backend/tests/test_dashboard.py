from apps.orgs.models import Membership, Role
from apps.orgs.services import create_organization
from apps.projects.models import Team, TeamMember

from .conftest import client_for, make_user


def test_dashboard_counts_and_filters(owner_client, org):
    a = owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()
    b = owner_client.post("/api/v1/projects", {"name": "Borealis", "kind": "BLANK"}, format="json").json()
    owner_client.post(f"/api/v1/projects/{a['id']}/rfis", {"question": "Q1"}, format="json")
    r = owner_client.post(f"/api/v1/projects/{a['id']}/rfis", {"question": "Q2"}, format="json").json()
    ans = owner_client.post(f"/api/v1/projects/{a['id']}/rfis/{r['number']}/responses", {"body": "A"}, format="json").json()
    owner_client.post(f"/api/v1/projects/{a['id']}/rfis/{r['number']}/approve", {"response_id": ans["responses"][0]["id"]}, format="json")
    owner_client.post(f"/api/v1/projects/{b['id']}/risks", {"event": "Key person leaves", "risk_level": "HIGH"}, format="json")
    d = owner_client.get("/api/v1/dashboard").json()
    assert d["totals"]["projects"] == 2
    assert d["totals"]["requests_total"] == 2 and d["totals"]["requests_open"] == 1
    assert d["requests_by_status"]["APPROVED"] == 1
    assert d["totals"]["risks_high"] == 1 and d["risks"]["by_level"]["HIGH"] == 1
    assert sum(d["trend"]["raised"]) == 2 and sum(d["trend"]["approved"]) == 1
    only_b = owner_client.get(f"/api/v1/dashboard?projects={b['id']}&range=4w").json()
    assert [p["name"] for p in only_b["projects"]] == ["Borealis"] and len(only_b["trend"]["raised"]) == 4
    assert len(only_b["all_projects"]) == 2


def test_dashboard_scoped_to_caller(owner_client, org):
    p = owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()
    owner_client.post(f"/api/v1/projects/{p['id']}/risks", {"event": "Secret risk"}, format="json")
    outsider = make_user(email="o@example.com")
    create_organization(user=outsider, name="Other")
    assert client_for(outsider).get("/api/v1/dashboard").json()["totals"]["projects"] == 0
    client = make_user(email="c@example.com")
    Membership.objects.create(organization=org, user=client, role=Role.CLIENT)
    TeamMember.objects.create(team=Team.objects.get(project_id=p["id"], name="Buy-side"), user=client)
    d = client_for(client).get("/api/v1/dashboard").json()
    assert d["totals"]["projects"] == 1 and d["totals"]["risks_open"] == 0
