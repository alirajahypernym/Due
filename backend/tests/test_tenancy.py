from apps.orgs.models import Membership, Role
from apps.orgs.services import create_organization
from apps.projects.models import TeamMember

from .conftest import client_for, make_user


def test_projects_are_invisible_across_organizations(owner_client, org):
    p = owner_client.post("/api/v1/projects", {"name": "Project Egg", "kind": "MA"}, format="json").json()
    outsider = make_user(email="out@example.com")
    create_organization(user=outsider, name="Other")
    c = client_for(outsider)
    assert c.get(f"/api/v1/projects/{p['id']}").status_code == 404
    assert c.get(f"/api/v1/projects/{p['slug']}").status_code == 404
    assert c.get("/api/v1/projects").json() == []


def test_forged_active_org_falls_back_to_real_membership(owner_client, org):
    outsider = make_user(email="out@example.com")
    other = create_organization(user=outsider, name="Other")
    s = owner_client.session
    s["active_org_id"] = other.id
    s.save()
    r = owner_client.get("/api/v1/orgs/active")
    assert r.status_code == 200 and r.json()["id"] == org.id


def test_switching_to_foreign_org_is_404(owner_client, org):
    outsider = make_user(email="out@example.com")
    other = create_organization(user=outsider, name="Other")
    assert owner_client.put("/api/v1/orgs/active", {"organization_id": other.id}, format="json").status_code == 404


def test_removed_member_loses_project_access(owner_client, org, owner):
    p = owner_client.post("/api/v1/projects", {"name": "Deal", "kind": "BLANK"}, format="json").json()
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    managers = owner_client.get(f"/api/v1/projects/{p['id']}/teams").json()[0]
    owner_client.post(f"/api/v1/projects/{p['id']}/teams/{managers['id']}/members", {"user_id": member.id}, format="json")
    mc = client_for(member)
    assert mc.get(f"/api/v1/projects/{p['id']}").status_code == 200
    assert owner_client.delete(f"/api/v1/orgs/members/{member.id}").status_code == 204
    assert not TeamMember.objects.filter(user=member).exists()
    assert mc.get(f"/api/v1/projects/{p['id']}").status_code in (403, 404)


def test_member_sees_only_projects_they_are_on(owner_client, org):
    owner_client.post("/api/v1/projects", {"name": "Secret", "kind": "BLANK"}, format="json")
    member = make_user(email="m2@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    assert client_for(member).get("/api/v1/projects").json() == []


def test_last_owner_cannot_be_demoted_or_removed(owner_client, owner):
    r = owner_client.put(f"/api/v1/orgs/members/{owner.id}", {"role": "MEMBER"}, format="json")
    assert r.status_code == 409 and r.json()["code"] == "last_owner"


def test_seat_limit_blocks_seated_invite_but_not_client(owner_client, org):
    org.max_seats = 1
    org.save()
    r = owner_client.post("/api/v1/orgs/invitations", {"email": "x@example.com", "role": "MEMBER"}, format="json")
    assert r.status_code == 409 and r.json()["code"] == "seat_limit"
    r = owner_client.post("/api/v1/orgs/invitations", {"email": "c@example.com", "role": "CLIENT"}, format="json")
    assert r.status_code == 201


def test_invitation_only_for_its_email(owner_client, org):
    inv = owner_client.post("/api/v1/orgs/invitations", {"email": "invitee@example.com", "role": "MEMBER"}, format="json").json()
    stranger = make_user(email="stranger@example.com")
    assert client_for(stranger).post(f"/api/v1/orgs/invitations/received/{inv['id']}/accept").status_code == 404
    invitee = make_user(email="invitee@example.com")
    r = client_for(invitee).post(f"/api/v1/orgs/invitations/received/{inv['id']}/accept")
    assert r.status_code == 200 and r.json()["id"] == org.id


def test_whitespace_project_name_rejected(owner_client):
    r = owner_client.post("/api/v1/projects", {"name": "   ", "kind": "BLANK"}, format="json")
    assert r.status_code == 400 and "name" in r.json()["fields"]


def test_managers_team_is_protected(owner_client):
    p = owner_client.post("/api/v1/projects", {"name": "Deal", "kind": "MA"}, format="json").json()
    teams = owner_client.get(f"/api/v1/projects/{p['id']}/teams").json()
    assert [t["name"] for t in teams] == ["Managers", "Sell-side", "Buy-side"]
    assert owner_client.delete(f"/api/v1/projects/{p['id']}/teams/{teams[0]['id']}").status_code == 409


def test_invite_several_people_at_once(owner_client, org, django_capture_on_commit_callbacks):
    """Legacy BulkInviteUsers: a list, all or nothing."""
    from django.core import mail

    bad = owner_client.post("/api/v1/orgs/invitations", {"invites": [{"email": "a@x.example", "role": "MEMBER"}, {"email": "nope", "role": "MEMBER"}]}, format="json")
    assert bad.status_code == 422 and bad.json()["message"].startswith("Person 2")
    assert not org.invitations.exists()
    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        ok = owner_client.post("/api/v1/orgs/invitations", {"invites": [{"email": "a@x.example", "role": "MEMBER", "name": "A"}, {"email": "c@client.example", "role": "CLIENT"}]}, format="json")
    assert ok.status_code == 201 and len(ok.json()) == 2 and len(mail.outbox) == 2
    org.max_seats = org.seats_used
    org.save(update_fields=["max_seats"])
    full = owner_client.post("/api/v1/orgs/invitations", {"invites": [{"email": "d@x.example", "role": "MEMBER"}]}, format="json")
    assert full.json()["code"] == "seat_limit"


def test_clients_and_vendors_dont_see_each_other_in_members(owner, org, django_user_model):
    """A bidder must not learn who the other bidders or vendors are (found in end-to-end QA)."""
    from apps.orgs.models import Membership, Role

    from .conftest import client_for

    people = {}
    for name, role in (("bidder-a", Role.CLIENT), ("bidder-b", Role.CLIENT), ("supplier", Role.VENDOR), ("staff", Role.MEMBER)):
        u = django_user_model.objects.create_user(email=f"{name}@example.com", password="x-long-password-1", name=name)
        Membership.objects.create(organization=org, user=u, role=role)
        people[name] = u

    def emails(user):
        r = client_for(user).get("/api/v1/orgs/members")
        assert r.status_code == 200
        return {m["user"]["email"] for m in r.json()["members"]}

    seen = emails(people["bidder-a"])
    assert {"bidder-a@example.com", "staff@example.com", owner.email} <= seen
    assert "bidder-b@example.com" not in seen and "supplier@example.com" not in seen
    assert "bidder-a@example.com" not in emails(people["supplier"])
    # Internal people still see everyone.
    assert {"bidder-a@example.com", "bidder-b@example.com", "supplier@example.com"} <= emails(people["staff"])


def test_bidders_see_only_their_own_project_teams(owner, org, owner_client, django_user_model):
    """Another bidder's team, its name and its people, stays hidden from a bidder."""
    from apps.orgs.models import Membership, Role

    from .conftest import client_for

    p = owner_client.post("/api/v1/projects", {"name": "Sale", "kind": "MA"}, format="json").json()
    base = f"/api/v1/projects/{p['id']}/teams"
    users = {}
    for name in ("a", "b"):
        u = django_user_model.objects.create_user(email=f"bidder-{name}@example.com", password="x-long-password-1", name=f"Bidder {name}")
        Membership.objects.create(organization=org, user=u, role=Role.CLIENT)
        t = owner_client.post(base, {"name": f"Bidder {name.upper()} team", "side": "BUY"}, format="json").json()
        owner_client.post(f"{base}/{t['id']}/members", {"user_id": u.id}, format="json")
        users[name] = u
    seen = client_for(users["a"]).get(base).json()
    names = {t["name"] for t in seen}
    people = {m["email"] for t in seen for m in t["members"]}
    assert names == {"Bidder A team"} and "bidder-b@example.com" not in people
    assert {"Bidder A team", "Bidder B team"} <= {t["name"] for t in owner_client.get(base).json()}


def test_bidders_dont_see_each_other_in_project_people(owner, org, owner_client, django_user_model):
    """Project cards, the overview and the data room's people list hide other bidders."""
    from apps.orgs.models import Membership, Role

    from .conftest import client_for

    p = owner_client.post("/api/v1/projects", {"name": "Sale", "kind": "MA"}, format="json").json()
    base = f"/api/v1/projects/{p['id']}"
    users = {}
    for name in ("a", "b"):
        u = django_user_model.objects.create_user(email=f"bidder-{name}@example.com", password="x-long-password-1", name=f"Bidder {name}")
        Membership.objects.create(organization=org, user=u, role=Role.CLIENT)
        t = owner_client.post(f"{base}/teams", {"name": f"Bidder {name.upper()}", "side": "BUY"}, format="json").json()
        owner_client.post(f"{base}/teams/{t['id']}/members", {"user_id": u.id}, format="json")
        users[name] = u
    a = client_for(users["a"])
    for path in (base, "/api/v1/projects", "/api/v1/projects/recent", f"{base}/dataroom/people"):
        r = a.get(path)
        assert r.status_code == 200 and "bidder-b@example.com" not in r.content.decode(), path
    assert "bidder-b@example.com" in owner_client.get(f"{base}/dataroom/people").content.decode()
