"""A project's entities, ENTITY answers, and entity details in exports (legacy entities)."""

from apps.orgs.models import Membership, Role
from apps.review.models import Question, QuestionType, Template

from .conftest import client_for, make_user
from .test_reports import make_template, page, text, tok, u
from .test_review import upload

P = "/api/v1/projects/{p}"


def test_entities_answers_and_report(owner_client, org):
    project = owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()
    base = P.format(p=project["id"])
    acme = owner_client.post(f"{base}/entities", {"name": "Acme  Pty Ltd", "kind": "ORGANIZATION", "region": "AU", "abn": "51 824 753 556", "acting_role": "ACTING_ALONE"}, format="json")
    assert acme.status_code == 201, acme.json()
    acme = acme.json()
    assert acme["name"] == "Acme Pty Ltd" and acme["abn"] == "51 824 753 556"
    # Fields that don't apply are cleared: a person has no ABN.
    jo = owner_client.post(f"{base}/entities", {"name": "Jo Citizen", "kind": "PERSON", "region": "AU", "abn": "123", "acting_role": "ACTING_AS_TRUSTEE", "trust_name": "Jo Family Trust"}, format="json").json()
    assert jo["abn"] == "" and jo["trust_name"] == "Jo Family Trust"
    assert len(owner_client.get(f"{base}/entities").json()["entities"]) == 2

    party = Question.objects.create(type=QuestionType.ENTITY, text="Parties", organization=org)
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    review = f"{base}/reviews/{it['id']}"
    assert owner_client.put(review, {"question_id": party.id, "value": "Acme"}, format="json").status_code == 422
    assert owner_client.put(review, {"question_id": party.id, "value": ["nope"]}, format="json").status_code == 422
    assert owner_client.put(review, {"question_id": party.id, "value": [acme["id"], jo["id"]]}, format="json").status_code == 200

    t = make_template(owner_client, page(text("t1", f"<p>Parties: {tok(party.id)}</p>")))
    html = "".join(owner_client.get(u(project, f"/{t['id']}?item={it['id']}")).json()["pages"])
    assert "Acme Pty Ltd and Jo Citizen" in html

    # Export with entity details chosen.
    org.plan = "TEAMS"
    org.save(update_fields=["plan"])
    Template.objects.filter(pk=t["id"]).update()
    from apps.reports.render import Renderer
    from apps.review.models import Entity

    e = Entity.objects.get(id=acme["id"])
    r = Renderer(None, None, {party.id: party}, {}, {}, {}, set(), entities={e.id: e}, entity_fields=["name", "kind", "abn"])
    assert r.display(party, [e.id]) == "Acme Pty Ltd (Entity type: Organization; ABN: 51 824 753 556)"
    pdf = owner_client.get(u(project, f"/export?as=docx&template={t['id']}&item={it['id']}&entity_fields=name,abn"))
    assert pdf.status_code == 200

    # Members edit; only managers delete; clients can't touch the list.
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    from apps.projects.models import Team, TeamMember

    TeamMember.objects.create(team=Team.objects.filter(project_id=project["id"], is_managers=False).first(), user=member)
    mc = client_for(member)
    assert mc.patch(f"{base}/entities/{jo['id']}", {"title": "Director"}, format="json").json()["title"] == "Director"
    assert mc.delete(f"{base}/entities/{jo['id']}").status_code == 403
    assert owner_client.delete(f"{base}/entities/{jo['id']}").status_code == 204
