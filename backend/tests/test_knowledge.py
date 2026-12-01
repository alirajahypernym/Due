"""Knowledge management: document sets and questionnaire sets."""

from unittest import mock

import pytest

from apps.dataroom.models import Item
from apps.knowledge.models import DocumentSetFile
from apps.orgs.models import Membership, Role
from apps.rfi.models import Rfi

from .conftest import client_for, make_user

K = "/api/v1/knowledge"


@pytest.fixture
def project(owner_client):
    return owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()


def upload(c, set_id, name, size=10):
    r = c.post(f"{K}/document-sets/{set_id}/uploads", {"name": name, "size": size, "content_type": "application/pdf"}, format="json")
    assert r.status_code == 201, r.json()
    with mock.patch("apps.dataroom.storage.head", return_value={"ContentLength": size}):
        done = c.post(f"{K}/document-sets/{set_id}/uploads/{r.json()['file_id']}/complete")
    assert done.status_code == 200, done.json()
    return r.json()["file_id"]


def test_document_set_versions_attach_sync_detach(owner_client, project):
    s = owner_client.post(f"{K}/document-sets", {"name": "Standard policies", "review_date": "2027-01-01"}, format="json").json()
    assert s["version"] == 1 and s["owners"][0]["email"] == "owner@example.com"
    upload(owner_client, s["id"], "Privacy.pdf")
    upload(owner_client, s["id"], "Code of conduct.pdf")
    upload(owner_client, s["id"], "privacy.pdf")  # a new version of the same file
    d = owner_client.get(f"{K}/document-sets/{s['id']}").json()
    assert d["version"] == 4 and sorted(f["name"] for f in d["files"]) == ["Code of conduct.pdf", "privacy.pdf"]
    assert d["history"][0]["name"] == "Privacy.pdf" and d["history"][0]["replaced_at"]

    with mock.patch("apps.dataroom.storage.copy") as copy:
        r = owner_client.post(f"{K}/document-sets/{s['id']}/attach", {"project_id": project["id"]}, format="json")
        assert r.status_code == 201 and r.json()["copied"] == 2 and copy.call_count == 2
        src, dst = copy.call_args.args
        assert "/knowledge/" in src and "/dataroom/" in dst
        again = owner_client.post(f"{K}/document-sets/{s['id']}/attach", {"project_id": project["id"]}, format="json")
        assert again.json()["code"] == "already_attached"
        folder = r.json()["folder_id"]
        assert Item.objects.filter(parent_id=folder, deleted_at__isnull=True).count() == 2

        upload(owner_client, s["id"], "Whistleblowing.pdf")
        link = owner_client.get(f"{K}/document-sets/{s['id']}").json()["links"][0]
        assert link["outdated"] and link["project"]["slug"] == project["slug"]
        assert owner_client.post(f"{K}/document-sets/{s['id']}/sync", {"project_id": project["id"]}, format="json").json()["copied"] == 1

    assert owner_client.post(f"{K}/document-sets/{s['id']}/detach", {"project_id": project["id"]}, format="json").json()["ok"]
    assert Item.objects.get(pk=folder).deleted_at is not None  # in the data room's trash, restorable
    assert owner_client.get(f"{K}/document-sets/{s['id']}").json()["links"] == []


def test_sets_are_for_the_organization_team(owner_client, org, project):
    s = owner_client.post(f"{K}/document-sets", {"name": "Set"}, format="json").json()
    client = make_user(email="client@example.com")
    Membership.objects.create(organization=org, user=client, role=Role.CLIENT)
    assert client_for(client).get(f"{K}/document-sets").status_code == 403
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    m = client_for(member)
    assert m.get(f"{K}/document-sets/{s['id']}").json()["can_edit"] is False
    assert m.patch(f"{K}/document-sets/{s['id']}", {"name": "Mine"}, format="json").status_code == 403
    # Attaching needs data-room management on the target project.
    assert m.post(f"{K}/document-sets/{s['id']}/attach", {"project_id": project["id"]}, format="json").status_code == 404
    assert DocumentSetFile.objects.count() == 0


def test_questionnaire_set_attaches_as_requests(owner_client, project):
    q = owner_client.post(f"{K}/questionnaire-sets", {"name": "Modern slavery SAQ"}, format="json").json()
    bad = owner_client.patch(f"{K}/questionnaire-sets/{q['id']}", {"questions": [{"question": "A", "priority": "Urgent"}]}, format="json")
    assert bad.json()["code"] == "invalid_priority"
    rows = [
        {"question": "Do you have a modern slavery policy?", "category": "legal & regulatory", "priority": "High"},
        {"question": "  ", "priority": ""},
        {"question": "Who audits your suppliers?", "details": "Name the firm", "category": "Audits", "priority": "low"},
    ]
    q = owner_client.patch(f"{K}/questionnaire-sets/{q['id']}", {"questions": rows, "source_name": "saq.xlsx"}, format="json").json()
    assert q["version"] == 2 and q["question_count"] == 2
    v = owner_client.post("/api/v1/vendors", {"name": "Northwind", "email": "ops@northwind.example"}, format="json").json()
    r = owner_client.post(f"{K}/questionnaire-sets/{q['id']}/attach", {"project_id": project["id"], "vendor_id": v["id"]}, format="json")
    assert r.status_code == 201 and r.json()["created"] == 2 and r.json()["unmatched_categories"] == ["Audits"]
    rfis = list(Rfi.objects.filter(project_id=project["id"]).order_by("number"))
    assert [x.priority for x in rfis] == ["HIGH", "LOW"] and all(x.vendor_id == v["id"] for x in rfis)
    assert rfis[0].categories.filter(name="Legal & Regulatory").exists()
    links = owner_client.get(f"{K}/questionnaire-sets/{q['id']}").json()["links"]
    assert links[0]["created"] == 2 and links[0]["vendor"] == "Northwind"
    supplier = owner_client.get(f"/api/v1/vendors/{v['id']}").json()
    assert supplier["outstanding"] == 2 and supplier["projects"][0]["project"]["slug"] == project["slug"]
    assert owner_client.get(f"{K}/questionnaire-sets/template").status_code == 200


def test_sending_the_same_version_twice_needs_confirmation(owner_client, project):
    q = owner_client.post(f"{K}/questionnaire-sets", {"name": "SAQ"}, format="json").json()
    owner_client.patch(f"{K}/questionnaire-sets/{q['id']}", {"questions": [{"question": "One?"}]}, format="json")
    url = f"{K}/questionnaire-sets/{q['id']}/attach"
    assert owner_client.post(url, {"project_id": project["id"]}, format="json").status_code == 201
    assert owner_client.post(url, {"project_id": project["id"]}, format="json").json()["code"] == "already_sent"
    assert owner_client.post(url, {"project_id": project["id"], "again": True}, format="json").status_code == 201
