"""Reports, report comments, project details and the template builder."""

import pytest

from apps.orgs.models import Membership, Role
from apps.orgs.services import create_organization
from apps.projects.models import Team, TeamMember
from apps.reports.models import ReportComment
from apps.review.models import CollectionItem, Question, QuestionType, Scope, Template

from .conftest import client_for, make_user
from .test_review import upload

P = "/api/v1/projects/{p}"
L = "/api/v1/library"


@pytest.fixture
def project(owner_client):
    return owner_client.post("/api/v1/projects", {"name": "Atlas", "kind": "MA"}, format="json").json()


def u(project, path=""):
    return P.format(p=project["id"]) + "/reports" + path


def tok(qid, label="x", coll=None):
    extra = f' data-collection-id="{coll}"' if coll else ""
    return f'<due-template-editor-reference-token data-reference-id="{qid}"{extra}>{label}</due-template-editor-reference-token>'


def text(eid, html, rules=None):
    return {"id": eid, "type": "TEXT", "order": 1, "rules": rules or [], "style": {"width": "100%"}, "htmlContent": html}


def page(*elements):
    return [{"id": "p1", "elements": [{"id": "c1", "type": "CONTAINER", "order": 1, "rules": [], "orientation": "VERTICAL", "children": list(elements)}]}]


@pytest.fixture
def qs(org):
    def q(t, scope=Scope.DOCUMENT_REVIEW, text="Q"):
        return Question.objects.create(type=t, scope=scope, text=text, organization=org)

    party = q(QuestionType.SHORT_TEXT, text="Counterparty")
    flag = q(QuestionType.BOOL, text="Has change of control?")
    coll = q(QuestionType.COLLECTION, text="Directors")
    name = q(QuestionType.SHORT_TEXT, text="Director name")
    CollectionItem.objects.create(collection=coll, question=name)
    company = q(QuestionType.SHORT_TEXT, scope=Scope.PROJECT_DETAILS, text="Target company")
    return {"party": party, "flag": flag, "coll": coll, "name": name, "company": company}


def make_template(owner_client, pages, **extra):
    t = owner_client.post(f"{L}/templates", {"name": "Custom review", "kind": "REVIEW"}, format="json").json()
    r = owner_client.patch(f"{L}/templates/{t['id']}", {"pages": pages, **extra}, format="json")
    assert r.status_code == 200, r.json()
    return r.json()


def test_tree_groups_documents_by_chapter(owner_client, project):
    upload(owner_client, project, "Lease.pdf", "Property Lease")
    upload(owner_client, project, "Constitution.pdf", "Constitution")
    upload(owner_client, project, "Misc.pdf")
    r = owner_client.get(u(project)).json()
    chapters = {c["name"]: c for c in r["chapters"]}
    assert "Real Estate" in chapters and "Corporate" in chapters and "Other" in chapters
    lease = chapters["Real Estate"]["templates"][0]
    assert lease["name"] == "Property Lease - Review Summary" and lease["documents"][0]["name"] == "Lease.pdf"
    assert r["documents"] == 3 and r["can_manage"] is True


def test_section_escapes_answers_and_sanitizes_template(owner_client, project, qs):
    it = upload(owner_client, project, "Deal.pdf")
    t = make_template(owner_client, page(text("t1", f"<p onclick='x()'>Party: {tok(qs['party'].id)}</p><script>alert(1)</script>")))
    assert "<script" not in str(t["pages"]) and "onclick" not in str(t["pages"])
    Template.objects.filter(pk=t["id"]).update(pages=page(text("t1", f"<p>Party: {tok(qs['party'].id)}</p><img src=x onerror=alert(1)>")))
    owner_client.put(P.format(p=project["id"]) + f"/reviews/{it['id']}", {"question_id": qs["party"].id, "value": "<b>Acme</b> & Co"}, format="json")
    r = owner_client.get(u(project, f"/{t['id']}?item={it['id']}")).json()
    html = "".join(r["pages"])
    assert "&lt;b&gt;Acme&lt;/b&gt; &amp; Co" in html
    assert "onerror" not in html and "<img" not in html
    assert r["answered"] == 1 and r["empty"] == 0


def test_unanswered_reads_none_identified(owner_client, project, qs):
    it = upload(owner_client, project, "Deal.pdf")
    t = make_template(owner_client, page(text("t1", f"<p>{tok(qs['party'].id)}</p>")))
    r = owner_client.get(u(project, f"/{t['id']}?item={it['id']}")).json()
    assert "None identified" in r["pages"][0] and r["empty"] == 1


def test_rules_hide_elements(owner_client, project, qs):
    it = upload(owner_client, project, "Deal.pdf")
    rule = [{"reference": qs["flag"].id, "value": "true"}]
    t = make_template(owner_client, page(text("t1", "<p>Always</p>"), text("t2", "<p>Change of control applies</p>", rule)))
    url = u(project, f"/{t['id']}?item={it['id']}")
    assert "Change of control" not in "".join(owner_client.get(url).json()["pages"])
    owner_client.put(P.format(p=project["id"]) + f"/reviews/{it['id']}", {"question_id": qs["flag"].id, "value": True}, format="json")
    assert "Change of control" in "".join(owner_client.get(url).json()["pages"])


def test_collection_table_repeats_rows_and_project_values_fill_in(owner_client, project, qs):
    it = upload(owner_client, project, "Deal.pdf")
    table = {
        "id": "tb", "type": "TABLE", "order": 2, "rules": [], "dataSource": {"type": "COLLECTION", "value": qs["coll"].id},
        "tableCells": [
            {"id": "h1", "rowNum": 1, "colNum": 1, "htmlContent": "<b>Director</b>"},
            {"id": "b1", "rowNum": 2, "colNum": 1, "htmlContent": tok(qs["name"].id, coll=qs["coll"].id)},
        ],
    }
    t = make_template(owner_client, page(text("t1", f"<h3>{tok(qs['company'].id)}</h3>"), table))
    base = P.format(p=project["id"]) + f"/reviews/{it['id']}"
    owner_client.put(base, {"question_id": qs["coll"].id, "value": ["r1", "r2"]}, format="json")
    owner_client.put(base, {"question_id": qs["name"].id, "row": "r1", "value": "Ada"}, format="json")
    owner_client.put(base, {"question_id": qs["name"].id, "row": "r2", "value": "Grace"}, format="json")
    assert owner_client.put(u(project, "/details"), {"question_id": qs["company"].id, "value": "Atlas Pty Ltd"}, format="json").status_code == 200
    html = "".join(owner_client.get(u(project, f"/{t['id']}?item={it['id']}")).json()["pages"])
    assert "Ada" in html and "Grace" in html and "Atlas Pty Ltd" in html and html.count("<tr>") == 3


def test_project_details_lists_project_questions_only(owner_client, project, qs):
    upload(owner_client, project, "Deal.pdf")
    make_template(owner_client, page(text("t1", f"{tok(qs['company'].id)} {tok(qs['party'].id)}")))
    # The custom template only reaches the report once the project uses it.
    from apps.review.models import ProjectTemplate

    t = Template.objects.get(name="Custom review")
    t.document_types.set([])
    ProjectTemplate.objects.create(project_id=project["id"], template=t)
    Template.objects.filter(pk=t.pk).update(kind="REPORT")
    r = owner_client.get(u(project, "/details")).json()
    ids = set(r["questions"])
    assert qs["company"].id in ids and qs["party"].id not in ids
    bad = owner_client.put(u(project, "/details"), {"question_id": qs["party"].id, "value": "x"}, format="json")
    assert bad.status_code == 422


def test_comments_resolve_and_delete_rights(owner_client, project, org):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    tid = owner_client.get(u(project)).json()["chapters"][0]["templates"][0]["id"]
    c = owner_client.post(u(project, f"/{tid}/comments"), {"item": it["id"], "body": "Check clause 4"}, format="json")
    assert c.status_code == 201
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    TeamMember.objects.create(team=Team.objects.get(project_id=project["id"], name="Sell-side"), user=member)
    mc = client_for(member)
    assert mc.get(u(project, f"/{tid}/comments?item={it['id']}")).json()[0]["body"] == "Check clause 4"
    assert mc.delete(u(project, f"/comments/{c.json()['id']}")).status_code == 403
    assert mc.patch(u(project, f"/comments/{c.json()['id']}"), {"resolved": True}, format="json").json()["resolved_by"]
    tree = owner_client.get(u(project)).json()
    assert tree["chapters"][0]["templates"][0]["documents"][0]["comments"] == 0
    assert owner_client.delete(u(project, f"/comments/{c.json()['id']}")).status_code == 204
    assert ReportComment.objects.count() == 0


def test_clients_cannot_open_reports(owner_client, project, org):
    client = make_user(email="cl@example.com")
    Membership.objects.create(organization=org, user=client, role=Role.CLIENT)
    TeamMember.objects.create(team=Team.objects.get(project_id=project["id"], name="Buy-side"), user=client)
    assert client_for(client).get(u(project)).status_code == 404


@pytest.fixture
def paid(org):
    org.plan = "TEAMS"
    org.save(update_fields=["plan"])
    return org


def test_trial_must_pick_a_plan_to_download(owner_client, project):
    """Legacy asked trial organizations to pick a plan before downloading a report."""
    r = owner_client.get(u(project, "/export?as=pdf"))
    assert r.status_code == 402 and r.json()["code"] == "plan_required"


def test_export_word_and_pdf(owner_client, project, paid):
    it = upload(owner_client, project, "Lease.pdf", "Property Lease")
    docx = owner_client.get(u(project, "/export?as=docx"))
    assert docx.status_code == 200 and docx["Content-Type"].startswith("application/vnd.openxmlformats")
    assert docx.content[:2] == b"PK" and 'filename="Atlas.docx"' in docx["Content-Disposition"]
    try:
        import weasyprint  # noqa: F401
    except OSError:
        pytest.skip("WeasyPrint's system libraries aren't on this machine's library path")
    tid = owner_client.get(u(project)).json()["chapters"][0]["templates"][0]["id"]
    pdf = owner_client.get(u(project, f"/export?as=pdf&template={tid}&item={it['id']}"))
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-"


def test_export_empty_project(owner_client, project, paid):
    r = owner_client.get(u(project, "/export?as=docx"))
    assert r.status_code == 409 and r.json()["code"] == "report_empty"


def test_builder_permissions_and_validation(owner_client, org):
    system = Template.objects.filter(system=True).first()
    assert owner_client.get(f"{L}/templates/{system.id}").json()["editable"] is False
    assert owner_client.patch(f"{L}/templates/{system.id}", {"name": "Mine"}, format="json").status_code == 403
    clone = owner_client.post(f"{L}/templates", {"from": system.id}, format="json").json()
    assert clone["editable"] and clone["name"].endswith("(copy)") and len(clone["pages"]) == len(system.pages)
    bad_img = page({"id": "i1", "type": "IMAGE", "order": 1, "imageSource": "https://evil.example/x.png"})
    assert owner_client.patch(f"{L}/templates/{clone['id']}", {"pages": bad_img}, format="json").status_code == 422
    nested = {"id": "x", "type": "CONTAINER", "children": [{"id": "y", "type": "CONTAINER", "children": [{"id": "z", "type": "CONTAINER", "children": [{"id": "w", "type": "CONTAINER", "children": [{"id": "v", "type": "CONTAINER", "children": []}]}]}]}]}
    assert owner_client.patch(f"{L}/templates/{clone['id']}", {"pages": [{"id": "p", "elements": [nested]}]}, format="json").status_code == 422
    member = make_user(email="m@example.com")
    Membership.objects.create(organization=org, user=member, role=Role.MEMBER)
    assert client_for(member).patch(f"{L}/templates/{clone['id']}", {"name": "x"}, format="json").status_code == 403
    other = make_user(email="o@example.com")
    create_organization(user=other, name="Other")
    assert client_for(other).get(f"{L}/templates/{clone['id']}").status_code == 404
    assert owner_client.delete(f"{L}/templates/{clone['id']}").status_code == 204
    assert owner_client.get(f"{L}/templates/{clone['id']}").status_code == 404


def test_review_settings_keep_report_templates(owner_client, project):
    report = Template.objects.filter(system=True, kind="REPORT").first()
    r = owner_client.put(u(project, "/templates"), {"template_ids": [report.id]}, format="json").json()
    assert [t["id"] for t in r if t["on"]] == [report.id]
    review = Template.objects.filter(system=True, kind="REVIEW").first()
    owner_client.put(P.format(p=project["id"]) + "/templates", {"template_ids": [review.id]}, format="json")
    assert owner_client.get(u(project)).json()["project"][0]["id"] == report.id


def test_demo_without_stripe_lets_trials_download(settings, client, django_user_model):
    """ENFORCE_PAID_FEATURES=false (the free Render demo) skips the plan gate."""
    from apps.billing.limits import require_plan
    from apps.orgs.models import Organization

    settings.ENFORCE_PAID_FEATURES = False
    require_plan(Organization(name="x", plan="TRIAL"), "Downloading reports")  # no error
