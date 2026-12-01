"""Supply chains behind a vendor: suppliers, their certificates, the chain itself,
spreadsheet import, and sending questionnaires to suppliers."""

from django.core import mail

from apps.knowledge.models import QuestionnaireSet
from apps.orgs.models import Invitation, Membership, Role
from apps.projects.models import TeamMember
from apps.rfi.models import Rfi, Supplier, Vendor

from .conftest import client_for, make_user

V = "/api/v1/vendors"


def vendor(c, name="Acme", email="ops@acme.example"):
    r = c.post(V, {"name": name, "email": email}, format="json")
    assert r.status_code == 201, r.json()
    return r.json()


def add(c, v, name, email, **extra):
    r = c.post(f"{V}/{v['id']}/suppliers", {"name": name, "email": email, **extra}, format="json")
    assert r.status_code == 201, r.json()
    return r.json()


def test_chain_certificates_and_loops(owner_client):
    v = vendor(owner_client)
    a = add(owner_client, v, "Alpha Metals", "a@alpha.example", certificates=["ISO 9001", "iso_14001"], workforce_size=120, category="Metals")
    b = add(owner_client, v, "Beta Mining", "b@beta.example", parent_id=a["id"])
    c = add(owner_client, v, "Gamma Ore", "g@gamma.example", parent_id=b["id"])
    assert a["certificates"] == ["ISO_9001", "ISO_14001"]

    chain = owner_client.get(f"{V}/{v['id']}/suppliers").json()
    by = {s["id"]: s for s in chain["suppliers"]}
    assert chain["vendor"]["name"] == "Acme" and by[a["id"]]["children_ids"] == [b["id"]] and by[c["id"]]["parent_id"] == b["id"]
    assert {x["value"] for x in chain["certificates"]} == {"ISO_9001", "ISO_14001", "OHSAS_18001"}

    # Unknown certificate, a loop, and a parent from another chain are all refused.
    assert owner_client.post(f"{V}/{v['id']}/suppliers", {"name": "X", "email": "x@x.example", "certificates": ["SOC2"]}, format="json").status_code == 400
    assert owner_client.patch(f"{V}/{v['id']}/suppliers/{a['id']}", {"parent_id": c["id"]}, format="json").json()["code"] == "supplier_loop"
    other = vendor(owner_client, "Other", "o@other.example")
    o = add(owner_client, other, "Omega", "om@omega.example")
    assert owner_client.patch(f"{V}/{v['id']}/suppliers/{a['id']}", {"parent_id": o["id"]}, format="json").status_code == 400

    # Suppliers get a vendor record for their requests, but don't crowd the vendor list.
    assert Vendor.objects.get(id=a["vendor_id"]).is_supplier
    assert {x["name"] for x in owner_client.get(V).json()} == {"Acme", "Other"}

    # Deleting the middle link keeps the supplier below it, one level up.
    assert owner_client.delete(f"{V}/{v['id']}/suppliers/{b['id']}").status_code == 204
    assert Supplier.objects.get(id=c["id"]).parent_id == a["id"]


def test_import_is_all_or_nothing(owner_client):
    v = vendor(owner_client)
    parent = add(owner_client, v, "Alpha", "a@alpha.example")
    bad = owner_client.post(f"{V}/{v['id']}/suppliers", {"suppliers": [{"name": "One", "email": "1@one.example"}, {"name": "Two", "email": "not-an-email"}]}, format="json")
    assert bad.status_code == 422 and bad.json()["message"].startswith("Row 3: email")
    assert Supplier.objects.count() == 1
    ok = owner_client.post(f"{V}/{v['id']}/suppliers", {"parent_id": parent["id"], "suppliers": [
        {"name": "One", "email": "1@one.example", "certificates": ["OHSAS 18001"]}, {"name": "Two", "email": "2@two.example", "workforce_size": 8},
    ]}, format="json")
    assert ok.status_code == 201 and ok.json() == {"created": 2}
    assert set(Supplier.objects.filter(parent_id=parent["id"]).values_list("name", flat=True)) == {"One", "Two"}


def test_other_org_and_externals_cannot_reach_a_chain(owner_client, org):
    v = vendor(owner_client)
    add(owner_client, v, "Alpha", "a@alpha.example")
    stranger = make_user(email="s@else.example")
    from apps.orgs.services import create_organization
    create_organization(user=stranger, name="Else")
    assert client_for(stranger).get(f"{V}/{v['id']}/suppliers").status_code == 404
    client = make_user(email="c@client.example")
    Membership.objects.create(organization=org, user=client, role=Role.CLIENT)
    assert client_for(client).get(f"{V}/{v['id']}/suppliers").status_code in (403, 404)


def test_send_questionnaire_keeps_suppliers_apart_and_invites_newcomers(owner_client, owner, org, django_capture_on_commit_callbacks):
    v = vendor(owner_client)
    known = make_user(email="a@alpha.example", name="Alpha person")
    Membership.objects.create(organization=org, user=known, role=Role.VENDOR)
    a = add(owner_client, v, "Alpha", "a@alpha.example")
    b = add(owner_client, v, "Beta", "b@beta.example")
    qs = QuestionnaireSet.objects.create(organization=org, name="Modern slavery SAQ", created_by=owner,
                                         questions=[{"question": "Do you audit your suppliers?"}, {"question": "Who signs off?"}])
    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        r = owner_client.post(f"{V}/{v['id']}/suppliers/send", {
            "name": "Supplier SAQ 2027", "due_date": "2027-03-31", "supplier_ids": [a["id"], b["id"]], "questionnaire_set_ids": [qs.id],
        }, format="json")
    assert r.status_code == 201, r.json()
    out = r.json()
    assert out["requests"] == 4 and out["invited"] == 1
    pid = out["project"]["id"]
    assert Rfi.objects.filter(project_id=pid).count() == 4
    assert Rfi.objects.filter(project_id=pid, vendor_id=a["vendor_id"]).count() == 2

    # The supplier already in Due sees its two requests and nothing of Beta's.
    assert client_for(known).get(f"/api/v1/projects/{pid}/rfis").json()["total"] == 2

    # The newcomer gets an invitation; accepting it puts them on their own team only.
    inv = Invitation.objects.get(email="b@beta.example")
    assert inv.role == Role.VENDOR and len(inv.team_ids) == 1 and any("b@beta.example" in m.to for m in mail.outbox)
    newcomer = make_user(email="b@beta.example", name="Beta person")
    assert client_for(newcomer).post(f"/api/v1/orgs/invitations/received/{inv.id}/accept").status_code == 200
    assert list(TeamMember.objects.filter(user=newcomer).values_list("team_id", flat=True)) == inv.team_ids
    assert client_for(newcomer).get(f"/api/v1/projects/{pid}/rfis").json()["total"] == 2

    # Nothing to send is refused.
    empty = owner_client.post(f"{V}/{v['id']}/suppliers/send", {"name": "X", "supplier_ids": [a["id"]]}, format="json")
    assert empty.json()["code"] == "empty_questionnaire"


def test_vendor_submits_a_questionnaire_once(owner_client, owner, org, django_capture_on_commit_callbacks):
    v = vendor(owner_client)
    known = make_user(email="a@alpha.example", name="Alpha person")
    Membership.objects.create(organization=org, user=known, role=Role.VENDOR)
    a = add(owner_client, v, "Alpha", "a@alpha.example")
    qs = QuestionnaireSet.objects.create(organization=org, name="ESG SAQ", created_by=owner, questions=[{"question": "Q1?"}, {"question": "Q2?"}])
    pid = owner_client.post(f"{V}/{v['id']}/suppliers/send", {"name": "ESG", "supplier_ids": [a["id"]], "questionnaire_set_ids": [qs.id]}, format="json").json()["project"]["id"]
    base = f"/api/v1/projects/{pid}/rfis/questionnaires"
    c = client_for(known)
    mine = c.get(base).json()
    assert mine["can_submit"] and mine["questionnaires"][0]["name"] == "ESG SAQ" and mine["questionnaires"][0]["total"] == 2
    assert mine["questionnaires"][0]["submitted_at"] is None
    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        r = c.post(f"{base}/submit", {"set_id": qs.id}, format="json")
    assert r.status_code == 201
    assert {m.to[0] for m in mail.outbox} >= {"a@alpha.example", "owner@example.com"}
    # Twice is harmless.
    assert c.post(f"{base}/submit", {"set_id": qs.id}, format="json").json()["already"] is True
    # The manager sees who submitted.
    seen = owner_client.get(base).json()["questionnaires"][0]
    assert seen["submissions"][0]["user"]["email"] == "a@alpha.example"
    # A questionnaire the vendor has no requests from can't be submitted.
    other = QuestionnaireSet.objects.create(organization=org, name="Other", created_by=owner, questions=[{"question": "Q?"}])
    assert c.post(f"{base}/submit", {"set_id": other.id}, format="json").status_code == 400
