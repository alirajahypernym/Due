"""Tasks and notifications."""

from unittest import mock

import pytest
from django.core import mail

from apps.accounts.models import NotificationSettings
from apps.dataroom.tasks import upload_alert
from apps.notifications.models import Notification
from apps.orgs.models import Membership, Role
from apps.projects.models import Team, TeamMember

from .conftest import client_for, make_user
from .test_dataroom import fake_upload


@pytest.fixture(autouse=True)
def _no_push():
    with mock.patch("apps.notifications.services.publish") as p:
        yield p


@pytest.fixture
def project(owner_client):
    return owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()


def t(project, path=""):
    return f"/api/v1/projects/{project['id']}/tasks{path}"


def member(org, project, email, role=Role.MEMBER, team=None):
    user = make_user(email=email, name=email.split("@")[0].title())
    Membership.objects.create(organization=org, user=user, role=role)
    tm = Team.objects.filter(project_id=project["id"], is_managers=False).first() if team is None else team
    if tm is None:
        tm = Team.objects.create(project_id=project["id"], name="Reviewers", side="BUY")
    TeamMember.objects.create(team=tm, user=user)
    return user


def test_numbers_title_and_archive(owner_client, project):
    assert owner_client.post(t(project), {"title": "  "}, format="json").json()["code"] == "title_required"
    a = owner_client.post(t(project), {"title": "Collect leases"}, format="json").json()
    owner_client.post(t(project), {"title": "Board minutes"}, format="json")
    assert owner_client.delete(t(project, f"/{a['number']}")).status_code == 204
    assert [x["number"] for x in owner_client.get(t(project)).json()["results"]] == [2]
    assert owner_client.get(t(project) + "?archived=1").json()["results"][0]["number"] == 1
    c = owner_client.post(t(project), {"title": "Third"}, format="json").json()
    assert c["number"] == 3
    restored = owner_client.post(t(project, "/1/restore")).json()
    assert restored["archived_at"] is None


def test_visibility_assignment_and_approval(owner_client, project, org, django_capture_on_commit_callbacks):
    alice = member(org, project, "alice@example.com")
    bob = member(org, project, "bob@example.com")
    outsider = make_user(email="out@example.com")
    Membership.objects.create(organization=org, user=outsider, role=Role.MEMBER)
    bad = owner_client.post(t(project), {"title": "X", "assignee_ids": [outsider.id]}, format="json")
    assert bad.json()["code"] == "invalid_assignee"
    with django_capture_on_commit_callbacks(execute=True):
        task = owner_client.post(t(project), {"title": "Review leases", "assignee_ids": [alice.id], "priority": "HIGH"}, format="json").json()
    assert Notification.objects.filter(user=alice, kind="task.assigned").exists()
    assert any("assigned to you" in m.subject for m in mail.outbox)

    a, b = client_for(alice), client_for(bob)
    assert a.get(t(project, f"/{task['number']}")).status_code == 200
    assert b.get(t(project, f"/{task['number']}")).status_code == 404  # no viewAllTasks, not involved
    assert b.get(t(project)).json()["results"] == []

    # The assignee moves it along, but can't approve it.
    assert a.post(t(project, f"/{task['number']}/move"), {"status": "IN_REVIEW"}, format="json").json()["status"] == "IN_REVIEW"
    assert a.post(t(project, f"/{task['number']}/approve")).status_code == 403
    assert a.patch(t(project, f"/{task['number']}"), {"title": "Mine now"}, format="json").status_code == 403
    done = owner_client.post(t(project, f"/{task['number']}/approve")).json()
    assert done["status"] == "DONE" and done["approved_by"]["id"] == owner_client.handler._force_user.id
    assert a.post(t(project, f"/{task['number']}/reopen")).status_code == 403
    assert owner_client.post(t(project, f"/{task['number']}/reopen")).json()["status"] == "IN_PROGRESS"
    kinds = [e["kind"] for e in owner_client.get(t(project, f"/{task['number']}")).json()["events"]]
    assert kinds[0] == "created" and kinds.count("status") == 3


def test_mentions_and_notification_levels(owner_client, project, org, django_capture_on_commit_callbacks):
    alice = member(org, project, "alice@example.com")
    bob = member(org, project, "bob@example.com")
    NotificationSettings.objects.update_or_create(user=bob, defaults={"level": "mentions"})
    NotificationSettings.objects.update_or_create(user=alice, defaults={"level": "none"})
    task = owner_client.post(t(project), {"title": "Board pack", "assignee_ids": [alice.id, bob.id]}, format="json").json()
    with django_capture_on_commit_callbacks(execute=True):
        owner_client.post(t(project, f"/{task['number']}/comments"), {"body": f"@[Bob]({bob.id}) can you check?"}, format="json")
        owner_client.post(t(project, f"/{task['number']}/comments"), {"body": "Plain update"}, format="json")
    assert list(Notification.objects.filter(user=bob).values_list("kind", flat=True)) == ["task.mention"]
    assert not Notification.objects.filter(user=alice).exists()
    detail = owner_client.get(t(project, f"/{task['number']}")).json()
    assert len(detail["comments"]) == 2 and detail["following"]


def test_links_follow_what_the_caller_can_see(owner_client, project, org):
    doc = fake_upload(owner_client, project, "lease.pdf")
    rfi = owner_client.post(f"/api/v1/projects/{project['id']}/rfis", {"question": "Send leases"}, format="json").json()
    task = owner_client.post(t(project), {"title": "Check", "document_ids": [doc["id"]], "rfi_ids": [rfi["id"]]}, format="json").json()
    assert task["documents"][0]["name"] == "lease.pdf" and task["rfis"][0]["number"] == 1
    assert owner_client.post(t(project), {"title": "X", "document_ids": ["nope"]}, format="json").json()["code"] == "invalid_document"
    client = member(org, project, "client@example.com", role=Role.CLIENT)
    c = client_for(client)
    assert c.post(t(project), {"title": "Mine"}, format="json").status_code == 403


def test_overview_and_inbox(owner_client, project, org, django_capture_on_commit_callbacks):
    alice = member(org, project, "alice@example.com")
    with django_capture_on_commit_callbacks(execute=True):
        owner_client.post(t(project), {"title": "Late", "assignee_ids": [alice.id], "due_date": "2020-01-01"}, format="json")
    a = client_for(alice)
    ov = a.get("/api/v1/tasks?assignee=me").json()
    assert ov["stats"]["overdue"] == 1 and ov["stats"]["mine"] == 1 and ov["results"][0]["overdue"]
    inbox = a.get("/api/v1/notifications").json()
    assert inbox["unread"] == 1 and inbox["results"][0]["url"].endswith("/tasks?open=1")
    assert a.post("/api/v1/notifications/read", {"all": True}, format="json").json()["unread"] == 0
    # Another person's notifications are never touched.
    assert owner_client.post("/api/v1/notifications/read", {"ids": [inbox["results"][0]["id"]]}, format="json").json()["marked"] == 0


def test_upload_alert_tells_managers_once(owner_client, project, org, owner, django_capture_on_commit_callbacks):
    uploader = member(org, project, "up@example.com")
    team = Team.objects.filter(project_id=project["id"], is_managers=False).first()
    team.flags = ["uploadAllItems", "viewAllItems"]
    team.save()
    with mock.patch("apps.dataroom.tasks.upload_alert.apply_async") as later:
        fake_upload(client_for(uploader), project, "a.pdf")
        fake_upload(client_for(uploader), project, "b.pdf")
    # fake_upload doesn't run on_commit; schedule directly the way it would.
    from datetime import timedelta

    from django.utils import timezone

    with django_capture_on_commit_callbacks(execute=True):
        upload_alert(project["id"], uploader.id, (timezone.now() - timedelta(minutes=5)).isoformat())
    n = Notification.objects.get(user=owner, kind="dataroom.uploaded")
    assert n.title.startswith("Up uploaded 2 files") and "a.pdf" in n.body
    assert later.call_count == 0  # on_commit callbacks weren't run in the upload requests


def test_upload_alerts_are_debounced(db):
    from apps.dataroom.tasks import schedule_upload_alert

    with mock.patch("apps.dataroom.tasks.upload_alert.apply_async") as later:
        schedule_upload_alert("p1", "u1")
        schedule_upload_alert("p1", "u1")
        schedule_upload_alert("p1", "u2")
    assert later.call_count == 2
