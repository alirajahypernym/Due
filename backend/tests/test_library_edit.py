"""Editing the organization's library (legacy CreateKeyIssue, EditKeyIssue, EditQuestion,
CloneQuestion, CloneTemplate)."""

from apps.orgs.models import Membership, Role
from apps.review.models import KeyIssue, Question, Template

from .conftest import client_for, make_user

L = "/api/v1/library"


def test_questions_edit_keep_option_ids_and_duplicate(owner_client):
    q = owner_client.post(f"{L}/questions", {"text": "Governing law?", "type": "SINGLE_CHOICE", "choices": ["NSW", "VIC"]}, format="json").json()
    nsw = next(c["id"] for c in q["choices"] if c["name"] == "NSW")
    r = owner_client.patch(f"{L}/questions/{q['id']}", {"text": "Which governing law?", "choices": ["NSW", "QLD"]}, format="json")
    assert r.status_code == 200 and r.json()["text"] == "Which governing law?"
    names = {c["name"]: c["id"] for c in r.json()["choices"]}
    assert set(names) == {"NSW", "QLD"} and names["NSW"] == nsw
    assert owner_client.patch(f"{L}/questions/{q['id']}", {"type": "BOOL"}, format="json").status_code == 400
    # System questions are read-only but can be copied.
    sys_q = Question.objects.filter(system=True).first()
    assert owner_client.patch(f"{L}/questions/{sys_q.id}", {"text": "x"}, format="json").status_code == 404
    copy = owner_client.post(f"{L}/questions/{sys_q.id}/duplicate").json()
    assert copy["text"] == sys_q.text and not copy["system"]


def test_key_issues_need_a_plan_then_can_be_edited(owner_client, org):
    body = {"title": "Change of control", "content": "Consent needed", "risk_rating": "HIGH", "document_type_ids": [],
            "conditions": [{"question_id": Question.objects.filter(system=True).first().id, "answer": "true"}]}
    trial = owner_client.post(f"{L}/key-issues", body, format="json")
    assert trial.status_code == 402 and trial.json()["code"] == "plan_required"
    org.plan = "TEAMS"
    org.save(update_fields=["plan"])
    k = owner_client.post(f"{L}/key-issues", body, format="json")
    assert k.status_code == 201, k.json()
    kid = k.json()["id"]
    assert owner_client.patch(f"{L}/key-issues/{kid}", {"risk_rating": "LOW", "title": "Change of control clause"}, format="json").json()["risk_rating"] == "LOW"
    assert owner_client.post(f"{L}/key-issues", {**body, "conditions": [{"question_id": "nope", "answer": "x"}]}, format="json").status_code == 400
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    assert client_for(member).patch(f"{L}/key-issues/{kid}", {"title": "x"}, format="json").status_code == 403
    assert owner_client.delete(f"{L}/key-issues/{kid}").status_code == 204
    assert KeyIssue.objects.get(id=kid).deleted_at is not None


def test_templates_duplicate(owner_client, org):
    src = Template.objects.filter(system=True).first()
    r = owner_client.post(f"{L}/templates", {"from": src.id}, format="json")
    assert r.status_code == 201
    t = Template.objects.get(id=r.json()["id"])
    assert t.organization_id == org.id and len(t.pages) == len(src.pages) and not t.system
