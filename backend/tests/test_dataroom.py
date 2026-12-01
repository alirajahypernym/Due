"""Data room: access rules, names, uploads, delete/restore, imports, zips."""

import io
from unittest import mock

import pytest
from openpyxl import Workbook

from apps.dataroom.models import Activity, Item
from apps.orgs.models import Membership, Role
from apps.projects.models import Team, TeamMember

from .conftest import client_for, make_user

D = "/api/v1/projects/{p}/dataroom"


@pytest.fixture
def project(owner_client):
    return owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()


def url(project, path=""):
    return D.format(p=project["id"]) + path


def folder(c, project, name, parent=None):
    r = c.post(url(project, "/folders"), {"name": name, "parent_id": parent}, format="json")
    assert r.status_code == 201, r.json()
    return r.json()


def member_on(org, project, team_name, role=Role.MEMBER, email="m@example.com"):
    u = make_user(email=email, name=email.split("@")[0].title())
    Membership.objects.create(organization=org, user=u, role=role)
    team = Team.objects.get(project_id=project["id"], name=team_name)
    TeamMember.objects.create(team=team, user=u)
    return u, team


def fake_upload(c, project, name="report.pdf", parent=None, size=10, placeholder=None):
    r = c.post(
        url(project, "/uploads"),
        {"name": name, "parent_id": parent, "placeholder_id": placeholder, "content_type": "application/pdf", "size": size},
        format="json",
    )
    assert r.status_code == 201, r.json()
    with mock.patch("apps.dataroom.storage.head", return_value={"ContentLength": size}):
        done = c.post(url(project, f"/uploads/{r.json()['upload_id']}/complete"))
    assert done.status_code == 200, done.json()
    return done.json()


def test_folder_names_get_suffixes_and_index(owner_client, project):
    a = folder(owner_client, project, "Finance")
    b = folder(owner_client, project, "finance")
    assert b["name"] == "finance (2)"
    folder(owner_client, project, "Corporate")
    items = owner_client.get(url(project, "/items")).json()["items"]
    assert [(i["name"], i["index"]) for i in items] == [("Corporate", "1"), ("Finance", "2"), ("finance (2)", "3")]
    assert a["can"]["manage"]


def test_invalid_names_rejected(owner_client, project):
    for bad in ["", "   ", "a/b", "..", "x" * 300]:
        r = owner_client.post(url(project, "/folders"), {"name": bad}, format="json")
        assert r.status_code == 422 and r.json()["code"] == "invalid_item_name", bad


def test_upload_flow_and_file_suffix(owner_client, project):
    f = folder(owner_client, project, "Contracts")
    one = fake_upload(owner_client, project, "Lease.pdf", f["id"])
    two = fake_upload(owner_client, project, "lease.pdf", f["id"])
    assert one["name"] == "Lease.pdf" and two["name"] == "lease (2).pdf"
    assert Activity.objects.filter(action="uploaded").count() == 2


def test_upload_not_received_when_sizes_differ(owner_client, project):
    r = owner_client.post(url(project, "/uploads"), {"name": "a.pdf", "content_type": "application/pdf", "size": 10}, format="json")
    with mock.patch("apps.dataroom.storage.head", return_value={"ContentLength": 99}):
        done = owner_client.post(url(project, f"/uploads/{r.json()['upload_id']}/complete"))
    assert done.status_code == 409 and done.json()["code"] == "upload_not_received"


def test_team_without_access_sees_nothing_then_navigation(owner_client, project, org):
    secret = folder(owner_client, project, "Secret")
    shared = folder(owner_client, project, "Shared", secret["id"])
    user, team = member_on(org, project, "Sell-side", email="s@example.com")
    # Sell-side has viewAllItems by default; take it away.
    team.flags = []
    team.save()
    c = client_for(user)
    assert c.get(url(project, "/items")).json()["items"] == []
    assert c.get(url(project, f"/items/{secret['id']}")).status_code == 404
    owner_client.put(url(project, f"/items/{shared['id']}/access"), {"entries": [{"team_id": team.id, "actions": ["view"]}]}, format="json")
    top = c.get(url(project, "/items")).json()["items"]
    assert [(i["name"], i["view"]) for i in top] == [("Secret", "navigation")]
    inner = c.get(url(project, f"/items?parent={secret['id']}")).json()["items"]
    assert [(i["name"], i["view"]) for i in inner] == [("Shared", "full")]
    assert inner[0]["can"]["manage"] is False


def test_download_needs_download_right(owner_client, project, org):
    f = folder(owner_client, project, "Docs")
    file = fake_upload(owner_client, project, "a.pdf", f["id"])
    user, team = member_on(org, project, "Buy-side", email="b@example.com")
    team.flags = []
    team.save()
    owner_client.put(url(project, f"/items/{f['id']}/access"), {"entries": [{"team_id": team.id, "actions": ["view"]}]}, format="json")
    c = client_for(user)
    r = c.get(url(project, f"/items/{file['id']}/download-link"))
    assert r.status_code == 403
    assert c.get(url(project, f"/items/{file['id']}/view-link")).status_code == 200
    assert Activity.objects.filter(action="viewed", actor=user).count() == 1
    c.get(url(project, f"/items/{file['id']}/view-link"))
    assert Activity.objects.filter(action="viewed", actor=user).count() == 1  # one row per 30 minutes


def test_access_rules_validated(owner_client, project):
    f = folder(owner_client, project, "Docs")
    team = Team.objects.get(project_id=project["id"], name="Buy-side")
    managers = Team.objects.get(project_id=project["id"], is_managers=True)
    bad = owner_client.put(url(project, f"/items/{f['id']}/access"), {"entries": [{"team_id": team.id, "actions": ["download"]}]}, format="json")
    assert bad.status_code == 422 and bad.json()["code"] == "invalid_item_access"
    mgr = owner_client.put(url(project, f"/items/{f['id']}/access"), {"entries": [{"team_id": managers.id, "actions": ["view"]}]}, format="json")
    assert mgr.status_code == 422 and mgr.json()["code"] == "invalid_team_access"
    ok = owner_client.put(url(project, f"/items/{f['id']}/access"), {"entries": [{"team_id": team.id, "actions": ["manage"]}]}, format="json")
    assert ok.json()["own"] == [{"team_id": team.id, "actions": ["view", "download", "upload", "manage"]}]


def test_external_manage_entry_counts_as_view(owner_client, project, org):
    f = folder(owner_client, project, "Docs")
    client_user, team = member_on(org, project, "Buy-side", role=Role.CLIENT, email="c@example.com")
    team.flags = []
    team.save()
    owner_client.put(url(project, f"/items/{f['id']}/access"), {"entries": [{"team_id": team.id, "actions": ["manage"]}]}, format="json")
    item = client_for(client_user).get(url(project, f"/items/{f['id']}")).json()["item"]
    assert item["view"] == "full" and item["can"]["manage"] is False and item["can"]["upload"] is False


def test_externals_kept_apart(owner_client, project, org):
    """A client never sees what another client (not on their team) uploaded."""
    drop = folder(owner_client, project, "Drop box")
    a, team_a = member_on(org, project, "Buy-side", role=Role.CLIENT, email="a@example.com")
    team_b = Team.objects.create(project_id=project["id"], name="Other bidder", side="BUY", flags=["viewAllItems", "uploadAllItems"])
    b = make_user(email="b2@example.com")
    Membership.objects.create(organization=org, user=b, role=Role.CLIENT)
    TeamMember.objects.create(team=team_b, user=b)
    team_a.flags = ["viewAllItems", "uploadAllItems"]
    team_a.save()
    fake_upload(client_for(a), project, "bid-a.pdf", drop["id"])
    seen_by_b = client_for(b).get(url(project, f"/items?parent={drop['id']}")).json()["items"]
    assert seen_by_b == []
    seen_by_owner = owner_client.get(url(project, f"/items?parent={drop['id']}")).json()["items"]
    assert [i["name"] for i in seen_by_owner] == ["bid-a.pdf"]


def test_delete_and_restore(owner_client, project):
    f = folder(owner_client, project, "Old")
    folder(owner_client, project, "Inner", f["id"])
    d = owner_client.delete(url(project, f"/items/{f['id']}")).json()
    assert owner_client.get(url(project, "/items")).json()["items"] == []
    dels = owner_client.get(url(project, "/deletions")).json()
    assert dels[0]["item_count"] == 2
    folder(owner_client, project, "Old")  # the name is free again
    r = owner_client.post(url(project, f"/deletions/{d['deletion_id']}/restore"))
    assert r.status_code == 200 and r.json()[0]["name"] == "Old (2)"
    assert owner_client.post(url(project, f"/deletions/{d['deletion_id']}/restore")).json()["code"] == "already_restored"


def test_move_into_itself_refused(owner_client, project):
    a = folder(owner_client, project, "A")
    b = folder(owner_client, project, "B", a["id"])
    r = owner_client.put(url(project, f"/items/{a['id']}/parent"), {"parent_id": b["id"]}, format="json")
    assert r.status_code == 422 and r.json()["code"] == "invalid_parent"


def test_index_import_builds_tree(owner_client, project):
    rows = [
        {"index": "1", "name": "Corporate"},
        {"index": "1.1", "name": "Constitution"},
        {"index": "1.2", "name": "Board minutes"},
        {"index": "2", "name": "Finance", "folder": True},
    ]
    r = owner_client.post(url(project, "/index-imports"), {"rows": rows}, format="json")
    assert r.status_code == 201 and r.json()["created"] == 4
    top = owner_client.get(url(project, "/items")).json()["items"]
    assert [(i["name"], i["kind"]) for i in top] == [("Corporate", "folder"), ("Finance", "folder")]
    inner = owner_client.get(url(project, f"/items?parent={top[0]['id']}")).json()["items"]
    assert all(i["is_placeholder"] for i in inner) and inner[0]["imported_index"] in ("1.2", "1.1")


def test_index_import_rejects_orphans(owner_client, project):
    r = owner_client.post(url(project, "/index-imports"), {"rows": [{"index": "3.1", "name": "Orphan"}]}, format="json")
    assert r.status_code == 422 and r.json()["code"] == "invalid_index"


def test_index_parse_and_formula_escape(owner_client, project):
    wb = Workbook()
    wb.active.append(["Index", "Name"])
    wb.active.append(["1", "=HYPERLINK(\"x\")"])
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    buf.name = "index.xlsx"
    r = owner_client.post(url(project, "/index-imports/parse"), {"file": buf}, format="multipart")
    assert r.status_code == 200 and r.json()["headers"] == ["Index", "Name"]
    from apps.core.sheets import cell_text

    assert cell_text("=1+1") == "'=1+1"


def test_placeholder_filled_by_upload(owner_client, project):
    ph = owner_client.post(url(project, "/placeholders"), {"name": "Lease.pdf"}, format="json").json()
    assert ph["is_placeholder"]
    filled = fake_upload(owner_client, project, "whatever.pdf", placeholder=ph["id"])
    assert filled["id"] == ph["id"] and filled["is_placeholder"] is False and filled["name"] == "Lease.pdf"


def test_zip_job_created_and_single_in_flight(owner_client, project, settings):
    settings.CELERY_TASK_ALWAYS_EAGER = False
    f = folder(owner_client, project, "Docs")
    fake_upload(owner_client, project, "a.pdf", f["id"])
    with mock.patch("apps.dataroom.views.build_zip.delay") as delay:
        r = owner_client.post(url(project, "/downloads"), {"item_ids": [f["id"]]}, format="json")
        assert r.status_code == 202 and r.json()["file_count"] == 1
        again = owner_client.post(url(project, "/downloads"), {"item_ids": [f["id"]]}, format="json")
        assert again.status_code == 409 and again.json()["code"] == "download_in_progress"
        assert delay.call_count == 1


def test_activity_is_for_managers_only(owner_client, project, org):
    user, _ = member_on(org, project, "Buy-side", email="x@example.com")
    assert client_for(user).get(url(project, "/activity")).status_code == 403
    assert owner_client.get(url(project, "/activity")).status_code == 200


def test_archived_project_refuses_writes(owner_client, project):
    owner_client.post(f"/api/v1/projects/{project['id']}/archive")
    r = owner_client.post(url(project, "/folders"), {"name": "X"}, format="json")
    assert r.status_code == 409 and r.json()["code"] == "project_archived"
    assert owner_client.get(url(project, "/items")).status_code == 200


def test_other_org_cannot_reach_room(owner_client, project):
    from apps.orgs.services import create_organization

    outsider = make_user(email="o@example.com")
    create_organization(user=outsider, name="Other")
    assert client_for(outsider).get(url(project, "/items")).status_code == 404


def test_document_types_seeded(owner_client, project):
    assert len(owner_client.get(url(project, "/document-types")).json()) == 54


def test_deleted_items_vanish_from_counts(owner_client, project):
    f = folder(owner_client, project, "F")
    x = folder(owner_client, project, "X", f["id"])
    assert owner_client.get(url(project, "/items")).json()["items"][0]["item_count"] == 1
    owner_client.delete(url(project, f"/items/{x['id']}"))
    assert owner_client.get(url(project, "/items")).json()["items"][0]["item_count"] == 0


def test_assigning_a_folder_assigns_its_files(owner_client, owner, project):
    """Legacy AssignDirToUsers: every file below a folder, with an optional document type."""
    from apps.dataroom.models import Assignment, DocumentType

    top = folder(owner_client, project, "Leases")
    sub = folder(owner_client, project, "2026", parent=top["id"])
    a = fake_upload(owner_client, project, "a.pdf", parent=top["id"])
    b = fake_upload(owner_client, project, "b.pdf", parent=sub["id"])
    dt = DocumentType.objects.filter(deleted_at__isnull=True).first()
    r = owner_client.put(url(project, f"/items/{top['id']}/assignees"), {"user_ids": [owner.id], "document_type_id": dt.id}, format="json")
    assert r.status_code == 200, r.json()
    assert set(Assignment.objects.filter(user=owner).values_list("item_id", flat=True)) == {a["id"], b["id"]}
    assert set(Item.objects.filter(id__in=[a["id"], b["id"]]).values_list("document_type_id", flat=True)) == {dt.id}
