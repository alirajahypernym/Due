"""A data room the size of a large deal: 10,000 files in 200 folders, five bidders.

Measures what a person waits for when they open a folder, search, or open a file,
and checks the query count doesn't grow with the size of the room."""

import time

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.dataroom.models import Item, ItemAccess
from apps.orgs.models import Membership, Role
from apps.projects.models import Team, TeamMember

from .conftest import client_for, make_user

FOLDERS, PER_FOLDER, BIDDERS = 200, 50, 5


@pytest.fixture
def big_room(owner_client, owner, org):
    p = owner_client.post("/api/v1/projects", {"name": "Big deal", "kind": "MA"}, format="json").json()
    folders = [Item(id=f"f{i:04d}", project_id=p["id"], kind=Item.FOLDER, name=f"Folder {i}", created_by=owner) for i in range(FOLDERS)]
    Item.objects.bulk_create(folders)
    files = [
        Item(id=f"d{i:04d}{j:03d}", project_id=p["id"], parent_id=f"f{i:04d}", kind=Item.FILE, name=f"Document {j}.pdf",
             created_by=owner, uploaded_by=owner, object_key=f"k/{i}/{j}", size=1000, content_type="application/pdf")
        for i in range(FOLDERS) for j in range(PER_FOLDER)
    ]
    Item.objects.bulk_create(files, batch_size=2000)
    bidders = []
    for b in range(BIDDERS):
        team = Team.objects.create(project_id=p["id"], name=f"Bidder {b}", side="BUY")
        # Each bidder sees its own 40 folders.
        ItemAccess.objects.bulk_create([ItemAccess(item_id=f"f{i:04d}", team=team, actions=["view", "download"], created_by=owner)
                                        for i in range(b * 40, b * 40 + 40)])
        for n in range(10):
            u = make_user(email=f"b{b}-{n}@bidder{b}.example", name=f"Bidder {b} person {n}")
            Membership.objects.create(organization=org, user=u, role=Role.CLIENT)
            TeamMember.objects.create(team=team, user=u)
            if n == 0:
                bidders.append((u, b))
    return p, bidders


def timed(c, url):
    start = time.perf_counter()
    with CaptureQueriesContext(connection) as q:
        r = c.get(url)
    return r, time.perf_counter() - start, len(q)


def test_large_room_stays_fast_and_bidders_stay_apart(owner_client, big_room):
    p, bidders = big_room
    base = f"/api/v1/projects/{p['id']}/dataroom"

    r, secs, queries = timed(owner_client, f"{base}/items")
    assert r.status_code == 200 and len(r.json()["items"]) == FOLDERS
    print(f"\nmanager, root: {secs:.3f}s, {queries} queries")
    assert secs < 1.0 and queries < 25

    r, secs, queries = timed(owner_client, f"{base}/items?parent=f0007")
    assert len(r.json()["items"]) == PER_FOLDER
    print(f"manager, folder: {secs:.3f}s, {queries} queries")
    assert secs < 1.0 and queries < 25

    r, secs, queries = timed(owner_client, f"{base}/search?q=Document 42")
    assert r.status_code == 200
    print(f"manager, search: {secs:.3f}s, {queries} queries")
    assert secs < 1.5

    for user, b in bidders:
        c = client_for(user)
        r, secs, queries = timed(c, f"{base}/items")
        names = {i["name"] for i in r.json()["items"]}
        assert names == {f"Folder {i}" for i in range(b * 40, b * 40 + 40)}, f"bidder {b} sees the wrong folders"
        print(f"bidder {b}, root: {secs:.3f}s, {queries} queries")
        assert secs < 1.0 and queries < 25
        # Another bidder's folder and file are invisible, not forbidden.
        other = ((b + 1) % BIDDERS) * 40
        assert c.get(f"{base}/items?parent=f{other:04d}").status_code == 404
        assert c.get(f"{base}/items/d{other:04d}001").status_code == 404
        assert c.get(f"{base}/items/d{other:04d}001/download-link").status_code == 404
        hits = c.get(f"{base}/search?q=Document 1").json()
        found = {i["parent_id"] for i in hits["items"]}
        assert found <= {f"f{i:04d}" for i in range(b * 40, b * 40 + 40)}

