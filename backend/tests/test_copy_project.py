"""Copying a project into another organization (legacy MigrateProject)."""

from unittest import mock

import pytest
from django.core.management import call_command

from apps.dataroom.models import Item
from apps.orgs.services import create_organization
from apps.projects.models import Project, TeamMember
from apps.review.models import FormValue, Question, QuestionType
from apps.rfi.models import Rfi

from .test_dataroom import fake_upload, folder, project, url  # noqa: F401


def test_copy_keeps_structure_answers_and_requests(owner_client, owner, org, project, django_capture_on_commit_callbacks):  # noqa: F811
    f = folder(owner_client, project, "Corporate")
    doc = fake_upload(owner_client, project, "Constitution.pdf", parent=f["id"])
    q = Question.objects.create(type=QuestionType.SHORT_TEXT, text="Name?", organization=org)
    FormValue.objects.create(project_id=project["id"], item_id=doc["id"], question=q, value="Acme", user=owner)
    rfi = owner_client.post(f"/api/v1/projects/{project['id']}/rfis", {"question": "Send the minutes", "document_ids": [doc["id"]]}, format="json").json()
    other = create_organization(user=owner, name="Other firm")
    with mock.patch("apps.dataroom.storage.copy") as cp, django_capture_on_commit_callbacks(execute=True):
        # Ids can start with "-", so values go after "=".
        call_command("copy_project", f"--project={project['slug']}", f"--to-org={other.id}", f"--as={owner.email}")
    new = Project.objects.get(organization=other)
    assert new.id != project["id"] and new.name == project["name"]
    items = {i.name: i for i in Item.objects.filter(project=new)}
    assert items["Constitution.pdf"].parent_id == items["Corporate"].id and items["Constitution.pdf"].object_key.startswith(f"{other.id}/")
    assert cp.call_count == 1
    assert FormValue.objects.get(project=new).item_id == items["Constitution.pdf"].id
    r = Rfi.objects.get(project=new)
    assert r.number == rfi["number"] and list(r.documents.values_list("id", flat=True)) == [items["Constitution.pdf"].id]
    assert TeamMember.objects.filter(team__project=new, team__is_managers=True, user=owner).exists()
    # The source is untouched.
    assert Item.objects.filter(project_id=project["id"]).count() == 2


def test_copy_needs_a_member_of_the_target(owner, project):  # noqa: F811
    stranger_org = create_organization(user=__import__("tests.conftest", fromlist=["make_user"]).make_user(email="x@else.example"), name="Else")
    with pytest.raises(Exception):
        call_command("copy_project", f"--project={project['slug']}", f"--to-org={stranger_org.id}", f"--as={owner.email}")
