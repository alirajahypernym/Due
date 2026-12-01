"""Requests (RFIs): lifecycle, visibility, and the QA findings they fix."""

import pytest
from django.core import mail

from apps.orgs.models import Membership, Role
from apps.projects.models import Team, TeamMember
from apps.rfi.models import Category, Rfi

from .conftest import client_for, make_user


@pytest.fixture
def project(owner_client):
    return owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()


def u(project, path=""):
    return f"/api/v1/projects/{project['id']}/rfis{path}"


def on_team(org, project, team_name, role=Role.MEMBER, email="m@example.com"):
    user = make_user(email=email, name=email.split("@")[0].title())
    Membership.objects.create(organization=org, user=user, role=role)
    team = Team.objects.get(project_id=project["id"], name=team_name)
    TeamMember.objects.create(team=team, user=user)
    return user, team


def test_categories_seeded(db):
    assert Category.objects.filter(parent__isnull=True, project__isnull=True).count() == 12
    assert Category.objects.filter(parent__isnull=False, project__isnull=True).count() == 52


def test_blank_request_refused(owner_client, project):
    """QA C3: whitespace-only requests were saved."""
    r = owner_client.post(u(project), {"question": "   "}, format="json")
    assert r.status_code == 422 and r.json()["code"] == "question_required"


def test_numbers_never_reused(owner_client, project):
    """QA M3."""
    a = owner_client.post(u(project), {"question": "A"}, format="json").json()
    owner_client.post(u(project), {"question": "B"}, format="json")
    owner_client.delete(u(project, f"/{a['number']}"))
    c = owner_client.post(u(project), {"question": "C"}, format="json").json()
    assert c["number"] == 3


def test_priority_change_keeps_approval(owner_client, project):
    """QA C1: changing priority reset an approved RFI to In Progress."""
    r = owner_client.post(u(project), {"question": "Send the leases", "assessment_criteria": "All signed"}, format="json").json()
    assert r["assessment_criteria"] == "All signed"  # QA C6
    ans = owner_client.post(u(project, f"/{r['number']}/responses"), {"body": "Uploaded"}, format="json").json()
    assert ans["status"] == "IN_PROGRESS"
    approved = owner_client.post(u(project, f"/{r['number']}/approve"), {"response_id": ans["responses"][0]["id"]}, format="json").json()
    assert approved["status"] == "APPROVED"
    after = owner_client.patch(u(project, f"/{r['number']}"), {"priority": "HIGH"}, format="json").json()
    assert after["status"] == "APPROVED" and after["priority"] == "HIGH"


def test_answers_not_auto_approved_and_locked_once_approved(owner_client, project):
    """QA C8."""
    r = owner_client.post(u(project), {"question": "Q"}, format="json").json()
    d = owner_client.post(u(project, f"/{r['number']}/responses"), {"body": "First"}, format="json").json()
    assert d["accepted_answer"] is None and d["status"] == "IN_PROGRESS"
    rid = d["responses"][0]["id"]
    owner_client.post(u(project, f"/{r['number']}/approve"), {"response_id": rid}, format="json")
    edit = owner_client.patch(u(project, f"/{r['number']}/responses/{rid}"), {"body": "Changed"}, format="json")
    assert edit.status_code == 409 and edit.json()["code"] == "accepted_answer_locked"
    owner_client.post(u(project, f"/{r['number']}/reopen"))
    assert owner_client.patch(u(project, f"/{r['number']}/responses/{rid}"), {"body": "Changed"}, format="json").status_code == 200


def test_comments_cannot_be_approved(owner_client, project):
    """QA M5."""
    r = owner_client.post(u(project), {"question": "Q"}, format="json").json()
    d = owner_client.post(u(project, f"/{r['number']}/responses"), {"body": "fyi", "is_comment": True}, format="json").json()
    assert d["status"] == "NOT_STARTED"
    bad = owner_client.post(u(project, f"/{r['number']}/approve"), {"response_id": d["responses"][0]["id"]}, format="json")
    assert bad.status_code == 422 and bad.json()["code"] == "not_an_answer"
    none = owner_client.post(u(project, f"/{r['number']}/approve"), {"response_id": ""}, format="json")
    assert none.status_code == 422


def test_search_covers_answers(owner_client, project):
    """QA M13."""
    r = owner_client.post(u(project), {"question": "Leases"}, format="json").json()
    owner_client.post(u(project, f"/{r['number']}/responses"), {"body": "See the Northwind agreement"}, format="json")
    found = owner_client.get(u(project) + "?q=northwind").json()
    assert [x["number"] for x in found["results"]] == [r["number"]]


def test_visibility(owner_client, project, org):
    buyer, buy_team = on_team(org, project, "Buy-side", role=Role.CLIENT, email="buyer@example.com")
    buy_team.flags = ["createRFIs"]
    buy_team.save()
    seller, sell_team = on_team(org, project, "Sell-side", role=Role.CLIENT, email="seller@example.com")
    sell_team.flags = []
    sell_team.save()
    bc = client_for(buyer)
    mine = bc.post(u(project), {"question": "Buyer's question"}, format="json").json()
    hidden = owner_client.post(u(project), {"question": "Internal only"}, format="json").json()
    sc = client_for(seller)
    assert sc.get(u(project)).json()["results"] == []
    assert sc.get(u(project, f"/{mine['number']}")).status_code == 404
    # The buyer's team shares the RFI with the sell-side team.
    owner_client.patch(u(project, f"/{mine['number']}"), {"audience_team_ids": [sell_team.id]}, format="json")
    # The seller is an external that shares no team with the buyer: still hidden.
    assert sc.get(u(project)).json()["results"] == []
    # An internal request shared with the sell-side is visible to them.
    owner_client.patch(u(project, f"/{hidden['number']}"), {"audience_team_ids": [sell_team.id]}, format="json")
    assert [x["number"] for x in sc.get(u(project)).json()["results"]] == [hidden["number"]]


def test_private_notes_hidden_from_externals(owner_client, project, org):
    seller, team = on_team(org, project, "Sell-side", role=Role.CLIENT, email="s2@example.com")
    r = owner_client.post(u(project), {"question": "Q", "audience_team_ids": [team.id]}, format="json").json()
    owner_client.post(u(project, f"/{r['number']}/responses"), {"body": "internal view", "private": True, "is_comment": True}, format="json")
    owner_client.post(u(project, f"/{r['number']}/responses"), {"body": "public answer"}, format="json")
    seen = client_for(seller).get(u(project, f"/{r['number']}")).json()["responses"]
    assert [x["body"] for x in seen] == ["public answer"]
    assert "notes" not in client_for(seller).get(u(project, f"/{r['number']}")).json()


def test_assignee_must_be_on_project(owner_client, project):
    stranger = make_user(email="x@example.com")
    r = owner_client.post(u(project), {"question": "Q", "assignee_ids": [stranger.id]}, format="json")
    assert r.status_code == 422 and r.json()["code"] == "invalid_assignee"


def test_assignment_email_and_reminder_throttle(owner_client, project, org, django_capture_on_commit_callbacks):
    seller, _ = on_team(org, project, "Sell-side", email="s3@example.com")
    with django_capture_on_commit_callbacks(execute=True):
        r = owner_client.post(u(project), {"question": "Send leases", "assignee_ids": [seller.id]}, format="json").json()
    assert any("assigned to you" in m.subject for m in mail.outbox)
    first = owner_client.post(u(project, f"/{r['number']}/remind"))
    assert first.status_code == 200 and first.json()["reminded"] == 1
    again = owner_client.post(u(project, f"/{r['number']}/remind"))
    assert again.status_code == 429 and again.json()["code"] == "reminder_throttled"


def test_import_maps_priority_category_and_skips_blank(owner_client, project):
    """QA C4/C5."""
    rows = [
        {"question": "Financial statements FY24", "priority": "High", "category": "Financial Information"},
        {"question": "   "},
        {"question": "Board minutes", "priority": "low", "category": "Legal & Regulatory"},
    ]
    r = owner_client.post(u(project, "/imports"), {"rows": rows}, format="json")
    assert r.status_code == 201 and r.json() == {"created": 2, "skipped": 1}
    got = owner_client.get(u(project)).json()["results"]
    assert got[0]["priority"] == "HIGH" and got[0]["categories"][0]["name"] == "Financial Information"
    bad = owner_client.post(u(project, "/imports"), {"rows": [{"question": "X", "priority": "urgent"}]}, format="json")
    assert bad.status_code == 422 and bad.json()["code"] == "invalid_import"


def test_export_works_for_viewers(owner_client, project, org):
    """QA C2: export answered 403."""
    owner_client.post(u(project), {"question": "Q"}, format="json")
    r = owner_client.get(u(project, "/export"))
    assert r.status_code == 200 and r["Content-Type"].startswith("application/vnd.openxmlformats")


def test_from_template_and_vendor_dashboard(owner_client, project):
    v = owner_client.post("/api/v1/vendors", {"name": "Northwind Freight", "email": "ops@northwind.example", "risk_level": "MEDIUM"}, format="json").json()
    templates = owner_client.get(u(project, "/from-template")).json()
    saq = next(t for t in templates if t["kind"] == "QUESTIONNAIRE" and t["questions"] > 0)
    r = owner_client.post(u(project, "/from-template"), {"template_id": saq["id"], "vendor_id": v["id"]}, format="json")
    assert r.status_code == 201 and r.json()["created"] == saq["questions"]
    first = Rfi.objects.filter(project_id=project["id"]).order_by("number").first()
    owner_client.post(u(project, f"/{first.number}/responses"), {"body": "Yes"}, format="json")
    d = owner_client.get(u(project, f"/{first.number}")).json()
    owner_client.post(u(project, f"/{first.number}/approve"), {"response_id": d["responses"][0]["id"]}, format="json")
    owner_client.patch(u(project, f"/{first.number}"), {"meets_criteria": "YES", "weight": 2}, format="json")
    dash = owner_client.get(u(project, "/dashboard")).json()
    row = dash["vendors"][0]
    assert row["vendor"]["name"] == "Northwind Freight" and row["approved"] == 1 and row["score"] == 1.0
    assert dash["summary"]["medium"] == 1


def test_status_cannot_be_set_to_approved_directly(owner_client, project):
    r = owner_client.post(u(project), {"question": "Q"}, format="json").json()
    bad = owner_client.patch(u(project, f"/{r['number']}"), {"status": "APPROVED"}, format="json")
    assert bad.status_code == 422 and bad.json()["code"] == "invalid_status"


def test_a_bidders_teammates_see_its_requests_but_other_bidders_dont(owner, org, owner_client, django_user_model):
    """Found in live QA: Emma's request was hidden from Daniel on the same bidder team,
    though the form says "Only your team and assignees"."""
    from apps.orgs.models import Membership, Role

    from .conftest import client_for

    p = owner_client.post("/api/v1/projects", {"name": "Sale", "kind": "MA"}, format="json").json()
    base = f"/api/v1/projects/{p['id']}"
    users = {}
    for team_name, people in (("Bidder A", ("a1", "a2")), ("Bidder B", ("b1",))):
        t = owner_client.post(f"{base}/teams", {"name": team_name, "side": "BUY", "flags": ["createRFIs"]}, format="json").json()
        for n in people:
            u = django_user_model.objects.create_user(email=f"{n}@example.com", password="x-long-password-1", name=n)
            Membership.objects.create(organization=org, user=u, role=Role.CLIENT)
            owner_client.post(f"{base}/teams/{t['id']}/members", {"user_id": u.id}, format="json")
            users[n] = u
    r = client_for(users["a1"]).post(f"{base}/rfis", {"question": "Bidder A question"}, format="json")
    assert r.status_code == 201
    n = r.json()["number"]
    assert client_for(users["a2"]).get(f"{base}/rfis/{n}").status_code == 200
    assert client_for(users["b1"]).get(f"{base}/rfis/{n}").status_code == 404
    assert "Bidder A question" not in client_for(users["b1"]).get(f"{base}/rfis").content.decode()
