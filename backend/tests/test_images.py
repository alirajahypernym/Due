"""Organization logo and project cover uploads."""

from unittest import mock

from apps.orgs.models import Membership, Role

from .conftest import client_for, make_user


def upload(c, path, ct="image/png", size=2048, head=None):
    r = c.post(path, {"content_type": ct, "size": size}, format="json")
    if r.status_code != 201:
        return r
    key = r.json()["key"]
    assert r.json()["upload"]["headers"]["If-None-Match"] == "*"
    meta = head if head is not None else {"ContentType": ct, "ContentLength": size}
    with mock.patch("apps.dataroom.storage.head", return_value=meta):
        return c.put(path, {"key": key}, format="json")


def test_logo_is_for_owners_and_admins_and_checked(owner_client, org):
    assert owner_client.post("/api/v1/orgs/active/logo", {"content_type": "image/svg+xml", "size": 10}, format="json").status_code == 400
    assert owner_client.post("/api/v1/orgs/active/logo", {"content_type": "image/png", "size": 6 * 1024 * 1024}, format="json").status_code == 400
    # A key outside the organization's own folder is refused.
    assert owner_client.put("/api/v1/orgs/active/logo", {"key": "other-org/branding/x.png"}, format="json").status_code == 400
    # What arrived must really be an image.
    assert upload(owner_client, "/api/v1/orgs/active/logo", head={"ContentType": "text/html", "ContentLength": 10}).status_code == 422
    r = upload(owner_client, "/api/v1/orgs/active/logo")
    assert r.status_code == 200 and r.json()["logo_url"]
    assert owner_client.get("/api/v1/auth/me").json()["organizations"][0]["logo_url"]
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    assert client_for(member).post("/api/v1/orgs/active/logo", {"content_type": "image/png", "size": 10}, format="json").status_code == 403
    assert owner_client.delete("/api/v1/orgs/active/logo").json()["logo_url"] is None


def test_cover_and_review_date(owner_client, org):
    p = owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()
    r = upload(owner_client, f"/api/v1/projects/{p['id']}/cover", ct="image/webp")
    assert r.status_code == 200 and r.json()["cover_url"]
    detail = owner_client.get(f"/api/v1/projects/{p['id']}").json()
    assert detail["cover_url"]
    assert owner_client.patch(f"/api/v1/projects/{p['id']}", {"review_date": "2027-06-30"}, format="json").json()["review_date"] == "2027-06-30"
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    assert client_for(member).post(f"/api/v1/projects/{p['id']}/cover", {"content_type": "image/png", "size": 10}, format="json").status_code in (403, 404)
