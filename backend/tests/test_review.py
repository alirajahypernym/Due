"""Review engine, suggestions and the risk register, against the real library."""

from unittest import mock

import pytest

from apps.dataroom.models import DocumentType, Item
from apps.orgs.models import Membership, Role
from apps.projects.models import Team, TeamMember
from apps.review import rules
from apps.review.models import KeyIssue, Question, QuestionType, Risk

from .conftest import client_for, make_user

P = "/api/v1/projects/{p}"


@pytest.fixture
def project(owner_client):
    return owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()


def u(project, path):
    return P.format(p=project["id"]) + path


def upload(c, project, name, type_name=None):
    r = c.post(u(project, "/dataroom/uploads"), {"name": name, "content_type": "application/pdf", "size": 5}, format="json")
    with mock.patch("apps.dataroom.storage.head", return_value={"ContentLength": 5}):
        it = c.post(u(project, f"/dataroom/uploads/{r.json()['upload_id']}/complete")).json()
    if type_name:
        dt = DocumentType.objects.get(display_name=type_name)
        c.put(u(project, f"/dataroom/items/{it['id']}/document-type"), {"document_type_id": dt.id}, format="json")
    return it


def lease_rule():
    """A real system rule for property leases with simple yes/no conditions."""
    for k in KeyIssue.objects.filter(document_types__display_name="Property Lease"):
        conds = [c for c in k.conditions if c.get("question_id")]
        types = set(Question.objects.filter(id__in=[c["question_id"] for c in conds]).values_list("type", flat=True))
        if conds and types == {"BOOL"} and not any(c.get("answer_is_ref") for c in conds):
            return k, conds
    raise AssertionError("no simple lease rule in the library")


def test_library_loaded(db):
    assert Question.objects.filter(system=True).count() == 2302
    assert KeyIssue.objects.filter(system=True).count() == 86


def test_checklist_for_lease(owner_client, project):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    r = owner_client.get(u(project, f"/reviews/{it['id']}")).json()
    titles = [s["title"] for s in r["sections"]]
    assert titles[0] == "Property Lease - Review Summary"
    assert r["can_answer"] and r["can_complete"]
    first = r["sections"][0]["inputs"][0]
    assert first["question_id"] in r["questions"]


def test_untyped_file_uses_other_template(owner_client, project):
    it = upload(owner_client, project, "Misc.pdf")
    r = owner_client.get(u(project, f"/reviews/{it['id']}")).json()
    assert [s["title"] for s in r["sections"]] == ["Other - Review Summary"]


def test_answer_validation_and_status(owner_client, project):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    bool_q = Question.objects.filter(type=QuestionType.BOOL, scope="DOCUMENT_REVIEW").first()
    bad = owner_client.put(u(project, f"/reviews/{it['id']}"), {"question_id": bool_q.id, "value": "maybe"}, format="json")
    assert bad.status_code == 422 and bad.json()["code"] == "invalid_answer"
    ok = owner_client.put(u(project, f"/reviews/{it['id']}"), {"question_id": bool_q.id, "value": True}, format="json")
    assert ok.status_code == 200
    assert Item.objects.get(pk=it["id"]).review_status == "IN_PROGRESS"
    date_q = Question.objects.filter(type=QuestionType.DATE).first()
    r = owner_client.put(u(project, f"/reviews/{it['id']}"), {"question_id": date_q.id, "value": "2026-02-30"}, format="json")
    assert r.status_code == 422


def test_rule_suggests_risk_then_accept_and_dismiss(owner_client, project):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    ki, conds = lease_rule()
    for c in conds:
        owner_client.put(u(project, f"/reviews/{it['id']}"), {"question_id": c["question_id"], "value": c["answer"] == "true"}, format="json")
    reg = owner_client.get(u(project, "/risks")).json()
    assert any(s["key_issue"]["id"] == ki.id for s in reg["suggestions"])
    acc = owner_client.post(u(project, "/risks/suggestions/accept"), {"key_issue_id": ki.id, "item_id": it["id"]}, format="json")
    assert acc.status_code == 201 and acc.json()["reference"] == 1 and acc.json()["documents"][0]["id"] == it["id"]
    reg = owner_client.get(u(project, "/risks")).json()
    assert not any(s["key_issue"]["id"] == ki.id for s in reg["suggestions"])
    again = owner_client.post(u(project, "/risks/suggestions/accept"), {"key_issue_id": ki.id, "item_id": it["id"]}, format="json")
    assert again.status_code == 409


def test_dismissed_suggestion_stays_dismissed(owner_client, project):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    ki, conds = lease_rule()
    for c in conds:
        owner_client.put(u(project, f"/reviews/{it['id']}"), {"question_id": c["question_id"], "value": c["answer"] == "true"}, format="json")
    owner_client.post(u(project, "/risks/suggestions/dismiss"), {"key_issue_id": ki.id, "item_id": it["id"]}, format="json")
    reg = owner_client.get(u(project, "/risks")).json()
    assert not any(s["key_issue"]["id"] == ki.id for s in reg["suggestions"])


def test_risk_validation(owner_client, project):
    empty = owner_client.post(u(project, "/risks"), {}, format="json")
    assert empty.status_code == 400 and "event" in empty.json()["fields"]
    textloss = owner_client.post(u(project, "/risks"), {"event": "Key supplier exits", "max_possible_loss": "abc-50e3"}, format="json")
    assert textloss.status_code == 400 and "max_possible_loss" in textloss.json()["fields"]
    nocur = owner_client.post(u(project, "/risks"), {"event": "Key supplier exits", "max_possible_loss": "5000"}, format="json")
    assert "max_possible_loss_currency" in nocur.json()["fields"]
    ok = owner_client.post(
        u(project, "/risks"),
        {"event": "Key supplier exits", "max_possible_loss": "5000", "max_possible_loss_currency": "AUD", "category": "FINANCIAL"},
        format="json",
    )
    assert ok.status_code == 201 and ok.json()["status"] == "OPEN" and ok.json()["category_label"] == "Financial"


def test_references_never_reused(owner_client, project):
    a = owner_client.post(u(project, "/risks"), {"event": "A"}, format="json").json()
    owner_client.post(u(project, "/risks"), {"event": "B"}, format="json")
    owner_client.delete(u(project, f"/risks/{a['id']}"))
    c = owner_client.post(u(project, "/risks"), {"event": "C"}, format="json").json()
    assert c["reference"] == 3


def test_clients_cannot_use_register_or_answer(owner_client, project, org):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    client = make_user(email="cl@example.com")
    Membership.objects.create(organization=org, user=client, role=Role.CLIENT)
    team = Team.objects.get(project_id=project["id"], name="Buy-side")
    TeamMember.objects.create(team=team, user=client)
    c = client_for(client)
    assert c.get(u(project, "/risks")).status_code == 403
    review = c.get(u(project, f"/reviews/{it['id']}")).json()
    assert review["can_answer"] is False
    q = Question.objects.filter(type="BOOL").first()
    assert c.put(u(project, f"/reviews/{it['id']}"), {"question_id": q.id, "value": True}, format="json").status_code == 403


def test_complete_review(owner_client, project):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    r = owner_client.post(u(project, f"/reviews/{it['id']}"), {}, format="json")
    assert r.json()["review_status"] == "REVIEWED"
    m = owner_client.get(u(project, "/metrics")).json()
    assert m["review"]["REVIEWED"] == 1


def test_owner_must_be_on_project(owner_client, project):
    stranger = make_user(email="st@example.com")
    r = owner_client.post(u(project, "/risks"), {"event": "X", "owner_ids": [stranger.id]}, format="json")
    assert r.status_code == 400 and "owner_ids" in r.json()["fields"]


def test_rules_engine():
    types = {"a": "BOOL", "b": "LONG_TEXT", "c": "SINGLE_CHOICE"}
    assert rules.all_hold([{"question_id": "a", "answer": "true"}], {"a": True}, types)
    assert not rules.all_hold([{"question_id": "a", "answer": "true"}], {"a": False}, types)
    assert not rules.all_hold([{"question_id": "a", "answer": "true"}], {}, types)
    assert rules.all_hold([{"question_id": "b", "answer": "true"}], {"b": "some text"}, types)
    assert rules.all_hold([{"question_id": "c", "answer": "Joint liability"}], {"c": "joint LIABILITY"}, types)
    assert not rules.all_hold([], {}, types)


def test_library_routes(owner_client):
    r = owner_client.get("/api/v1/library/questions?q=mortgage").json()
    assert r["total"] > 0
    t = owner_client.get("/api/v1/library/templates?kind=REVIEW").json()
    assert len(t) == 45
    k = owner_client.get("/api/v1/library/key-issues").json()
    assert len(k) == 86
    made = owner_client.post("/api/v1/library/questions", {"text": "Is there a guarantor?", "type": "BOOL"}, format="json")
    assert made.status_code == 201 and made.json()["system"] is False
