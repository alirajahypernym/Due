"""Guided set-up for questionnaire, answer-questions and self-assessment projects."""

from apps.knowledge.models import QuestionnaireSet
from apps.orgs.models import Membership, Role
from apps.projects.models import Project, TeamMember
from apps.rfi.models import Rfi

from .conftest import make_user

G = "/api/v1/projects/guided"


def test_send_questionnaire_to_vendors(owner_client, owner, org):
    v = owner_client.post("/api/v1/vendors", {"name": "Fabrikam", "email": "ops@fabrikam.example"}, format="json").json()
    qs = QuestionnaireSet.objects.create(organization=org, name="SAQ", created_by=owner, questions=[{"question": "A?"}, {"question": "B?"}])
    r = owner_client.post(G, {"kind": "SEND_QUESTIONNAIRE", "name": "Tender 2027", "due_date": "2027-05-01", "vendor_ids": [v["id"]], "questionnaire_set_ids": [qs.id]}, format="json")
    assert r.status_code == 201, r.json()
    p = Project.objects.get(id=r.json()["project"]["id"])
    assert p.kind == "SEND_QUESTIONNAIRE" and p.transaction_type == "TENDER" and str(p.target_date) == "2027-05-01"
    assert Rfi.objects.filter(project=p, vendor_id=v["id"], source_set=qs).count() == 2 and r.json()["invited"] == 1
    assert owner_client.post(G, {"kind": "SEND_QUESTIONNAIRE", "name": "X", "vendor_ids": [v["id"]]}, format="json").json()["code"] == "empty_questionnaire"


def test_answer_questions_with_a_request_list_and_members(owner_client, org):
    colleague = make_user(email="c@example.com")
    Membership.objects.create(organization=org, user=colleague, role=Role.MEMBER)
    r = owner_client.post(G, {
        "kind": "ANSWER_QUESTIONS", "name": "Customer DDQ", "description": "Answer Acme's questionnaire",
        "requests": [{"question": "Do you hold ISO 27001?", "priority": "High"}, {"question": "  "}],
        "members": [{"user_id": colleague.id, "manager": False}],
    }, format="json")
    assert r.status_code == 201, r.json()
    p = Project.objects.get(id=r.json()["project"]["id"])
    assert p.transaction_type == "QUESTIONNAIRE" and p.description == "Answer Acme's questionnaire"
    assert list(Rfi.objects.filter(project=p).values_list("question", "priority")) == [("Do you hold ISO 27001?", "HIGH")]
    assert TeamMember.objects.filter(team__project=p, user=colleague, team__is_managers=False).exists()
    stranger = make_user(email="s@else.example")
    assert owner_client.post(G, {"kind": "ANSWER_QUESTIONS", "name": "X", "members": [{"user_id": stranger.id}]}, format="json").status_code == 400


def test_self_assessment_records_type_and_laws(owner_client):
    opts = owner_client.get(f"{G}/options").json()
    law = opts["laws"][0]["value"]
    r = owner_client.post(G, {"kind": "SELF_ASSESSMENT", "name": "MSA 2027", "assessment_type": "MODERN_SLAVERY", "applicable_laws": [law]}, format="json")
    assert r.status_code == 201, r.json()
    p = Project.objects.get(id=r.json()["project"]["id"])
    assert p.transaction_type == "SELF_ASSESSMENT" and p.assessment_type == "MODERN_SLAVERY" and p.applicable_laws[0]["name"] == law
    assert owner_client.post(G, {"kind": "SELF_ASSESSMENT", "name": "X", "assessment_type": "MODERN_SLAVERY", "applicable_laws": ["made-up"]}, format="json").status_code == 400
