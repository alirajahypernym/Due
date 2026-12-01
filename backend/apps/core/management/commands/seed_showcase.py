"""A realistic demo deal for a hosted demo: "Project Harbour", the sale of Coastal Freight
Holdings Pty Ltd, run by Metis Legal for the seller, with two competing bidders.

It adds people for every role (all with DEV_SEED_PASSWORD), a data room of real-looking
PDF, Word and Excel documents shared per bidder, requests and answers, document reviews,
a risk register, tasks, parties to the deal, an activity history, and knowledge and vendor
records. Run after seed_dev; it does nothing if Project Harbour already exists.
Refuses to run unless DEBUG is on or SEED_DEMO=true."""

from __future__ import annotations

import io
from datetime import date, timedelta
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

PROJECT = "Project Harbour"
TARGET = "Coastal Freight Holdings Pty Ltd"

# email, name, organization role, job title
PEOPLE = {
    "james": ("james.whitfield@metislegal.example", "James Whitfield", "ADMIN", "Partner, Metis Legal"),
    "priya": ("priya.nair@metislegal.example", "Priya Nair", "MEMBER", "Senior Associate, Metis Legal"),
    "michael": ("michael.torres@coastalfreight.example", "Michael Torres", "MEMBER", "CFO, Coastal Freight"),
    "emma": ("emma.clarke@northbridgecapital.example", "Emma Clarke", "CLIENT", "Director, Northbridge Capital"),
    "liam": ("liam.chen@harbourpoint.example", "Liam Chen", "CLIENT", "Investment Manager, Harbour Point Partners"),
}

NORTHBRIDGE, HARBOUR_POINT = "Bidder · Northbridge Capital", "Bidder · Harbour Point Partners"

# folder -> {bidder team: actions}; files: (name, kind, document type, builder key)
ROOM = [
    ("01 Corporate", {NORTHBRIDGE: ["view", "download"], HARBOUR_POINT: ["view", "download"]}, [
        ("Constitution of Coastal Freight Holdings Pty Ltd.pdf", "pdf", "CONSTITUTION", "constitution"),
        ("Shareholders Agreement (2019).pdf", "pdf", "SHAREHOLDERS_AGREEMENT", "sha"),
        ("Board minutes - FY25.pdf", "pdf", "BOARD_MINUTES", "minutes"),
        ("ASIC company extract.pdf", "pdf", "COMPANY_EXTRACT", "extract"),
    ]),
    ("02 Financial", {NORTHBRIDGE: ["view", "download"], HARBOUR_POINT: ["view", "download"]}, [
        ("FY24 Audited Financial Statements.pdf", "pdf", "FINANCIAL_STATEMENT", "fs"),
        ("FY25 Management Accounts.xlsx", "xlsx", "TRIAL_BALANCE", "accounts"),
        ("Income tax return FY24.pdf", "pdf", "INCOME_TAX_RETURN", "tax"),
    ]),
    ("03 Material contracts", {NORTHBRIDGE: ["view", "download"], HARBOUR_POINT: ["view"]}, [
        ("Master Services Agreement - Pacific Retail Group.pdf", "pdf", "CUSTOMER_CONTRACT", "msa"),
        ("Customer Agreement - Southern Foods.pdf", "pdf", "CUSTOMER_CONTRACT", "southern"),
        ("Fleet Lease Agreement - TruckLease Australia.pdf", "pdf", "VENDOR_SUPPLIER_CONTRACT", "fleet"),
        ("Loan Facility Agreement - Commonwealth Bank.pdf", "pdf", "LOAN_AGREEMENT", "loan"),
    ]),
    ("04 Employment", {NORTHBRIDGE: ["view"]}, [
        ("Executive Employment Agreement - CEO.pdf", "pdf", "EMPLOYMENT_AGREEMENT", "ceo"),
        ("Coastal Freight Enterprise Agreement 2023.pdf", "pdf", "ENTERPRISE_AGREEMENT", "ea"),
        ("Employee census - November 2026.xlsx", "xlsx", None, "census"),
    ]),
    ("05 Property", {NORTHBRIDGE: ["view", "download"], HARBOUR_POINT: ["view", "download"]}, [
        ("Lease - Port Botany Warehouse.pdf", "pdf", "PROPERTY_LEASE", "botany"),
        ("Lease - Melbourne Distribution Centre.pdf", "pdf", "PROPERTY_LEASE", "melbourne"),
    ]),
    ("06 Legal and regulatory", {NORTHBRIDGE: ["view", "download"], HARBOUR_POINT: ["view", "download"]}, [
        ("Litigation summary.pdf", "pdf", "RELATED_DOCUMENT", "litigation"),
        ("Insurance schedule FY26.pdf", "pdf", "RELATED_DOCUMENT", "insurance"),
        ("Privacy Policy.docx", "docx", "COMPANY_POLICY", "privacy"),
    ]),
    ("07 Seller working papers", {}, [
        ("Draft Disclosure Letter (internal).docx", "docx", None, "disclosure"),
        ("Sale process timeline.pdf", "pdf", None, "timeline"),
    ]),
]

CSS = """
@page { size: A4; margin: 22mm 20mm 24mm;
  @bottom-left { content: "Project Harbour · Confidential"; font: 8pt Helvetica; color: #8a8f99 }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt Helvetica; color: #8a8f99 } }
body { font: 10.5pt/1.55 Georgia, serif; color: #1b2233 }
.mast { border-bottom: 2px solid #1b2a4a; padding-bottom: 10px; margin-bottom: 26px; display: flex; justify-content: space-between }
.brand { font: 600 9pt Helvetica; letter-spacing: .14em; text-transform: uppercase; color: #1b2a4a }
.ref { font: 8.5pt Helvetica; color: #6b7280; text-align: right }
h1 { font-weight: normal; font-size: 22pt; margin: 0 0 4px; color: #101828 }
.sub { font: 10pt Helvetica; color: #4b5563; margin-bottom: 22px }
h2 { font: 600 10.5pt Helvetica; text-transform: uppercase; letter-spacing: .06em; color: #1b2a4a; margin: 22px 0 6px }
p { margin: 0 0 8px; text-align: justify }
table { width: 100%; border-collapse: collapse; margin: 6px 0 14px; font: 9.5pt Helvetica }
td, th { border-bottom: 1px solid #e5e7eb; padding: 5px 6px; text-align: left; vertical-align: top }
th { color: #4b5563; font-weight: 600; background: #f6f7f9 }
td.n { text-align: right }
.sign { margin-top: 30px; display: flex; gap: 40px; font: 9.5pt Helvetica }
.sign div { flex: 1; border-top: 1px solid #9ca3af; padding-top: 6px }
"""


def _clauses(*items):
    return "".join(f"<h2>{i}. {h}</h2>" + "".join(f"<p>{i}.{j} {t}</p>" for j, t in enumerate(ps, 1)) for i, (h, ps) in enumerate(items, 1))


def _table(head, rows, numeric=()):
    th = "".join(f"<th>{h}</th>" for h in head)
    body = "".join("<tr>" + "".join(f'<td class="{"n" if k in numeric else ""}">{c}</td>' for k, c in enumerate(r)) + "</tr>" for r in rows)
    return f"<table><tr>{th}</tr>{body}</table>"


def _sign(a, b):
    return f'<div class="sign"><div>Signed for {a}</div><div>Signed for {b}</div></div>'


DOCS = {
    "constitution": ("Constitution", "Coastal Freight Holdings Pty Ltd · ACN 612 448 903 · adopted 14 March 2016, amended 2 August 2021", _clauses(
        ("Preliminary", ["This constitution is adopted under section 136 of the Corporations Act 2001 (Cth) and displaces the replaceable rules.",
                         "Words defined in the Corporations Act have the same meaning in this constitution."]),
        ("Share capital", ["The directors may issue shares on terms they decide, subject to clause 4 of the Shareholders Agreement.",
                           "No shares may be transferred to a person who is not an existing member without the prior written consent of the board."]),
        ("Directors", ["The company must have at least two and no more than seven directors.",
                       "A director may be appointed by ordinary resolution or by the board to fill a casual vacancy."]),
        ("Change of control", ["A transfer of more than 50% of the issued shares requires approval by special resolution of members."]),
    )),
    "sha": ("Shareholders Agreement", "Between the Torres Family Trust, Coastal Ventures Fund I and Coastal Freight Holdings Pty Ltd · 1 July 2019", _clauses(
        ("Shareholdings", ["The shareholdings at the date of this agreement are as set out in Schedule 1."]),
        ("Pre-emptive rights", ["A shareholder wishing to sell must first offer its shares to the other shareholders pro rata at the same price.",
                                "Offers lapse if not accepted within 30 business days."]),
        ("Drag and tag", ["Holders of 75% or more of the shares may require all shareholders to sell on the same terms to a bona fide third-party purchaser.",
                          "Minority shareholders may tag along on any sale of more than 50% of the shares."]),
        ("Termination", ["This agreement terminates on completion of a sale of all the shares to a single purchaser."]),
    ) + _table(["Schedule 1 · Shareholder", "Shares", "%"], [["Torres Family Trust", "6,000,000", "60.0"], ["Coastal Ventures Fund I", "3,500,000", "35.0"], ["Employee Share Trust", "500,000", "5.0"]], (1, 2)) + _sign("the Torres Family Trust", "Coastal Ventures Fund I")),
    "minutes": ("Board minutes · FY25", "Meetings of the board of directors, July 2024 to June 2025", _table(
        ["Date", "Resolution", "Outcome"],
        [["22 Aug 2024", "Adopt FY24 audited financial statements", "Approved"], ["14 Nov 2024", "Renew Port Botany lease for 3 years", "Approved, subject to rent review"],
         ["20 Feb 2025", "Engage Metis Legal and Hartley Advisory for a sale process", "Approved"], ["15 May 2025", "Approve FY26 budget and capex of A$4.2m", "Approved"]]) + _clauses(
        ("Sale process", ["The board noted indicative interest from three financial sponsors and resolved to run a two-stage process.",
                          "The chair noted the change of control clause in the Pacific Retail Group agreement and asked management to seek a consent strategy."]))),
    "extract": ("ASIC current company extract", "Extracted 18 November 2026", _table(
        ["Field", "Detail"],
        [["Name", TARGET], ["ACN", "612 448 903"], ["ABN", "51 612 448 903"], ["Type", "Australian proprietary company, limited by shares"],
         ["Registered office", "Level 9, 1 Bligh Street, Sydney NSW 2000"], ["Directors", "Michael Torres; Helen Ashworth; Rajiv Menon"], ["Secretary", "Helen Ashworth"]])),
    "fs": ("Audited financial statements · FY24", "For the year ended 30 June 2024 · audited by Pemberton & Co", _table(
        ["Income statement (A$'000)", "FY24", "FY23"], [["Revenue", "84,512", "76,940"], ["Cost of services", "(61,873)", "(57,105)"], ["Gross profit", "22,639", "19,835"],
                                                       ["Operating expenses", "(11,204)", "(10,377)"], ["EBITDA", "14,118", "12,054"], ["Net profit after tax", "6,902", "5,611"]], (1, 2)) + _table(
        ["Balance sheet (A$'000)", "30 Jun 2024", "30 Jun 2023"], [["Total assets", "58,330", "52,018"], ["Borrowings", "(18,500)", "(20,000)"], ["Net assets", "27,415", "22,903"]], (1, 2)) + _clauses(
        ("Auditor's opinion", ["In our opinion the financial report gives a true and fair view of the financial position of the group as at 30 June 2024."]))),
    "tax": ("Income tax return · FY24", "Company tax return summary prepared by Pemberton & Co", _table(
        ["Item", "A$"], [["Taxable income", "9,861,000"], ["Tax payable at 30%", "2,958,300"], ["PAYG instalments", "(2,700,000)"], ["Balance payable", "258,300"]], (1,))),
    "msa": ("Master Services Agreement", "Between Coastal Freight Operations Pty Ltd and Pacific Retail Group Ltd · 1 September 2022 · term 5 years", _clauses(
        ("Services", ["The supplier will provide line-haul and last-mile transport services for the customer's stores in NSW, VIC and QLD."]),
        ("Charges", ["Charges are as set out in Schedule 2 and are reviewed annually against CPI.", "Invoices are payable within 45 days."]),
        ("Change of control", ["The customer may terminate this agreement on 60 days' notice if the supplier undergoes a change of control without the customer's prior written consent.",
                               "Consent must not be unreasonably withheld where the incoming owner is of good financial standing."]),
        ("Liability", ["Each party's liability is capped at the charges paid in the 12 months before the claim."]),
    ) + _sign("Coastal Freight Operations Pty Ltd", "Pacific Retail Group Ltd")),
    "southern": ("Customer Agreement", "Between Coastal Freight Operations Pty Ltd and Southern Foods Pty Ltd · 15 January 2024", _clauses(
        ("Term", ["The agreement runs for 3 years and renews automatically for 1-year periods unless either party gives 90 days' notice."]),
        ("Volumes", ["The customer commits to a minimum of 1,200 pallet movements per month."]),
        ("Assignment", ["Neither party may assign this agreement without the other's consent. A change of control is not an assignment."]),
    ) + _sign("Coastal Freight Operations Pty Ltd", "Southern Foods Pty Ltd")),
    "fleet": ("Fleet Lease Agreement", "Between TruckLease Australia Pty Ltd and Coastal Freight Operations Pty Ltd · 48 prime movers", _clauses(
        ("Lease", ["The lessor leases the vehicles listed in Schedule 1 for 60 months from delivery."]),
        ("Rent", ["Monthly rent is A$612,000 plus GST, fixed for the term."]),
        ("Return conditions", ["Vehicles must be returned in good repair, fair wear and tear excepted, with no more than 600,000 km."]),
    )),
    "loan": ("Loan Facility Agreement", "Commonwealth Bank of Australia and Coastal Freight Holdings Pty Ltd · A$25,000,000", _clauses(
        ("Facility", ["A$25m revolving facility maturing 30 June 2028."]),
        ("Covenants", ["Leverage (net debt / EBITDA) must not exceed 2.5x, tested quarterly.", "Interest cover must be at least 4.0x."]),
        ("Review event", ["A change of control is a review event; the bank may require repayment within 90 days."]),
    )),
    "ceo": ("Executive Employment Agreement", "Coastal Freight Holdings Pty Ltd and Michael Torres · Chief Executive Officer", _clauses(
        ("Remuneration", ["Fixed remuneration of A$480,000 including superannuation.", "A short-term incentive of up to 40% of fixed remuneration."]),
        ("Change of control", ["On a change of control, unvested incentives vest in full and the executive may resign on 1 month's notice with a payment of 6 months' fixed remuneration."]),
        ("Restraint", ["A 12-month non-compete and non-solicit apply after employment ends."]),
    )),
    "ea": ("Coastal Freight Enterprise Agreement 2023", "Approved by the Fair Work Commission · nominal expiry 30 June 2026", _clauses(
        ("Coverage", ["Covers drivers, warehouse operators and fleet maintenance employees in NSW and VIC."]),
        ("Wages", ["Wages increase by 4% on 1 July 2023, 3.5% on 1 July 2024 and 3.5% on 1 July 2025."]),
        ("Overtime", ["Overtime after 38 ordinary hours is paid at 150% for the first 3 hours and 200% thereafter."]),
    )),
    "botany": ("Lease · Port Botany Warehouse", "Lessor: Sydney Ports Property Trust · 14 Foreshore Road, Port Botany NSW · 18,400 m²", _clauses(
        ("Term", ["Term of 5 years from 1 December 2022, expiring 30 November 2027, with one further option of 5 years."]),
        ("Rent", ["Base rent A$2,944,000 a year, increasing by 3.25% annually; market review on exercise of the option."]),
        ("Assignment and change of control", ["A change in control of the lessee is taken to be an assignment and needs the lessor's consent."]),
        ("Make good", ["The lessee must remove its fit-out and restore the premises at the end of the lease."]),
    )),
    "melbourne": ("Lease · Melbourne Distribution Centre", "Lessor: Dandenong Industrial Holdings · 220 Greens Road, Dandenong South VIC · 11,200 m²", _clauses(
        ("Term", ["Term of 7 years from 1 March 2021."]), ("Rent", ["Base rent A$1,568,000 a year, fixed increases of 3%."]),
        ("Change of control", ["No consent is needed for a change of control of the lessee."]),
    )),
    "litigation": ("Litigation summary", "Current and threatened claims as at 15 November 2026", _table(
        ["Matter", "Status", "Estimated exposure"], [["Former driver v Coastal Freight Operations (unfair dismissal)", "Conciliation listed Feb 2027", "A$85,000"],
                                                   ["Damage claim - Southern Foods stock loss (March 2026)", "Under insurer review", "A$240,000 (insured)"],
                                                   ["SafeWork NSW improvement notice - forklift traffic plan", "Closed, complied", "Nil"]])),
    "insurance": ("Insurance schedule · FY26", "Policies in force at 1 July 2026", _table(
        ["Policy", "Insurer", "Limit", "Expiry"], [["Public and products liability", "QBE", "A$20,000,000", "30 Jun 2027"], ["Motor fleet", "Allianz", "Market value", "30 Jun 2027"],
                                                 ["Goods in transit", "Zurich", "A$1,500,000 per load", "30 Jun 2027"], ["Directors and officers", "Chubb", "A$10,000,000", "30 Jun 2027"]])),
    "timeline": ("Sale process timeline", "Internal · prepared by Hartley Advisory for the board", _table(
        ["Milestone", "Date"], [["Data room opens to bidders", "3 November 2026"], ["Management presentations", "24-26 November 2026"],
                                ["Final bids due", "12 December 2026"], ["Preferred bidder selected", "19 December 2026"], ["Signing target", "30 January 2027"]])),
}


def _pdf(key) -> bytes:
    from weasyprint import HTML

    title, sub, body = DOCS[key]
    html = (f"<html><head><style>{CSS}</style></head><body><div class='mast'><span class='brand'>Coastal Freight Holdings</span>"
            f"<span class='ref'>Project Harbour data room<br>Ref CFH-{abs(hash(key)) % 9000 + 1000}</span></div>"
            f"<h1>{title}</h1><div class='sub'>{sub}</div>{body}</body></html>")
    return HTML(string=html).write_pdf()


def _xlsx(key) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill

    wb = Workbook()
    ws = wb.active
    if key == "accounts":
        ws.title = "P&L FY25"
        rows = [["A$'000", "Jul-Sep", "Oct-Dec", "Jan-Mar", "Apr-Jun", "FY25"],
                ["Revenue", 22104, 23580, 21987, 24411, None], ["Cost of services", -16210, -17044, -16102, -17611, None],
                ["Operating expenses", -2950, -3010, -2890, -3105, None]]
        for r in rows:
            ws.append(r)
        for i in range(2, 5):
            ws.cell(i, 6).value = f"=SUM(B{i}:E{i})"
        ws.append(["EBITDA", "=SUM(B2:B4)", "=SUM(C2:C4)", "=SUM(D2:D4)", "=SUM(E2:E4)", "=SUM(F2:F4)"])
    else:
        ws.title = "Census"
        ws.append(["Employee ID", "Role", "Location", "Employment type", "Start date", "Base salary (A$)", "Covered by EA"])
        roles = [("Driver", "Port Botany", 78500, "Yes"), ("Warehouse operator", "Dandenong", 64200, "Yes"), ("Fleet technician", "Port Botany", 82300, "Yes"),
                 ("Operations manager", "Sydney HQ", 138000, "No"), ("Customer service", "Sydney HQ", 68900, "No")]
        for n in range(1, 61):
            role, loc, pay, ea = roles[n % len(roles)]
            ws.append([f"CF{1000 + n}", role, loc, "Full time" if n % 7 else "Part time", date(2015 + n % 10, 1 + n % 12, 1 + n % 27), pay + (n % 9) * 850, ea])
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1B2A4A")
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width = 20
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _docx(key) -> bytes:
    from docx import Document

    d = Document()
    if key == "privacy":
        d.add_heading("Privacy Policy", 0)
        d.add_paragraph("Coastal Freight Holdings Pty Ltd and its related companies (Coastal Freight) handle personal information under the Privacy Act 1988 (Cth).")
        for h, t in (("What we collect", "Names, contact details and delivery addresses of consignees; driver licence details of employees and contractors; GPS data from vehicles."),
                     ("How we use it", "To deliver goods, manage our fleet safely, and meet our legal obligations."),
                     ("Overseas disclosure", "Our transport management system is hosted in Singapore by Logistix Cloud Pte Ltd."),
                     ("Last reviewed", "This policy was last reviewed in March 2021.")):
            d.add_heading(h, 1)
            d.add_paragraph(t)
    else:
        d.add_heading("Draft Disclosure Letter", 0)
        d.add_paragraph("INTERNAL DRAFT · privileged and confidential · not for release to bidders")
        for h, t in (("General disclosures", "All information in the Project Harbour data room as at 10 December 2026."),
                     ("Warranty 7.3 (Material contracts)", "The Pacific Retail Group MSA may be terminated on a change of control without consent. Consent request to be sent after signing."),
                     ("Warranty 9.1 (Employees)", "A review of overtime payments under the Enterprise Agreement identified possible underpayments of about A$310,000 for FY22-FY24."),
                     ("Warranty 11.2 (Property)", "The Port Botany lease treats a change of control as an assignment requiring the lessor's consent.")):
            d.add_heading(h, 1)
            d.add_paragraph(t)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


BUILD = {"pdf": (_pdf, "application/pdf"), "xlsx": (_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
         "docx": (_docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")}


class Command(BaseCommand):
    help = "Create the Project Harbour demo deal (DEBUG or SEED_DEMO=true only)."

    def handle(self, *args, **opts):
        import environ

        env = environ.Env()
        if not settings.DEBUG and not env.bool("SEED_DEMO", default=False):
            raise CommandError("seed_showcase only runs with DJANGO_DEBUG=true or SEED_DEMO=true.")
        password = env("DEV_SEED_PASSWORD", default=None)
        if not password:
            raise CommandError("Set DEV_SEED_PASSWORD first.")
        from apps.accounts.models import User
        from apps.orgs.models import Organization

        owner = User.objects.filter(email=env("DEV_SEED_EMAIL", default="demo@due.localhost")).first()
        org = Organization.objects.filter(owner=owner).first() if owner else None
        if not org:
            raise CommandError("Run seed_dev first.")
        if org.projects.filter(name=PROJECT, deleted_at__isnull=True).exists():
            self.stdout.write("Project Harbour already exists.")
            return
        # All or nothing: a half-built deal would never be finished (the check above skips it).
        with transaction.atomic():
            self._build(org, owner, password)
        self.stdout.write(self.style.SUCCESS(f"Seeded {PROJECT} for {org.name}"))

    # ------------------------------------------------------------------------------
    def _build(self, org, owner, password):
        from apps.accounts.models import NotificationSettings, User
        from apps.dataroom import storage
        from apps.dataroom.models import Activity, Assignment, DocumentType, Item, ItemAccess
        from apps.dataroom.room import Room
        from apps.knowledge.models import QuestionnaireSet
        from apps.orgs.models import Membership
        from apps.projects.access import access_for
        from apps.projects.models import Flag, Side, Team, TeamMember
        from apps.projects.services import create_project
        from apps.review import services as review
        from apps.review.models import Entity, Risk
        from apps.rfi import services as rfis
        from apps.rfi.access import RfiAccess
        from apps.rfi.models import Category, Vendor
        from apps.tasks import services as tasks
        from apps.tasks.access import TaskAccess

        now = timezone.now()

        def ago(days, hours=0):
            return now - timedelta(days=days, hours=hours)

        # People -------------------------------------------------------------------
        u = {"ali": owner, "sara": User.objects.get(email="sara@due.localhost"), "daniel": User.objects.get(email="daniel@buyer.localhost")}
        for k, (email, name, role, title) in PEOPLE.items():
            user, created = User.objects.get_or_create(email=email, defaults={"name": name, "email_verified_at": now})
            if created:
                user.set_password(password)
                user.save()
                NotificationSettings.objects.get_or_create(user=user)
            Membership.objects.get_or_create(organization=org, user=user, defaults={"role": role})
            u[k] = user
        storage.ensure_bucket()

        with transaction.atomic():
            project = create_project(organization=org, creator=owner, name=PROJECT, kind="MA",
                                     description=f"Sell-side due diligence for the sale of {TARGET}, a Sydney-based freight and logistics group. "
                                                 "Two bidders are in the second round: Northbridge Capital and Harbour Point Partners.",
                                     target_date=date.today() + timedelta(days=21))
            project.review_date = date.today() + timedelta(days=14)
            project.industry, project.sector = "Transport and logistics", "Road freight and warehousing"
            project.save(update_fields=["review_date", "industry", "sector"])
            teams = {t.name: t for t in project.teams.all()}
            managers = next(t for t in teams.values() if t.is_managers)
            for k in ("james", "priya", "sara"):
                TeamMember.objects.get_or_create(team=managers, user=u[k])
            TeamMember.objects.get_or_create(team=teams["Sell-side"], user=u["michael"])
            # The starter Buy-side team becomes Northbridge's; each bidder sees only what it's given.
            nb = teams["Buy-side"]
            nb.name, nb.flags = NORTHBRIDGE, [Flag.CREATE_RFIS.value]
            nb.save(update_fields=["name", "flags"])
            hp = Team.objects.create(project=project, name=HARBOUR_POINT, side=Side.BUY, flags=[Flag.CREATE_RFIS.value])
            TeamMember.objects.get_or_create(team=nb, user=u["emma"])
            TeamMember.objects.get_or_create(team=nb, user=u["daniel"])
            TeamMember.objects.get_or_create(team=hp, user=u["liam"])
            bidders = {NORTHBRIDGE: nb, HARBOUR_POINT: hp}

            # Data room ----------------------------------------------------------------
            types = {d.name: d for d in DocumentType.objects.all()}
            files = {}
            day = 30
            for folder_name, shares, docs in ROOM:
                folder = Item.objects.create(project=project, kind=Item.FOLDER, name=folder_name, created_by=owner, created_at=ago(day), updated_at=ago(day))
                for team_name, actions in shares.items():
                    ItemAccess.objects.create(item=folder, team=bidders[team_name], actions=actions, created_by=owner)
                for name, kind, dtype, key in docs:
                    build, ct = BUILD[kind]
                    data = build(key)
                    obj = storage.file_key(org.id, project.id, f"showcase-{key}", name, ct)
                    storage.client().put_object(Bucket=storage.bucket(), Key=obj, Body=data, ContentType=ct)
                    uploader = u["michael"] if folder_name[:2] in ("02", "04") else u["priya"]
                    t = ago(day, hours=3)
                    it = Item.objects.create(project=project, parent=folder, kind=Item.FILE, name=name, created_by=uploader, created_at=t, updated_at=t,
                                             object_key=obj, size=len(data), content_type=ct, uploaded_by=uploader, uploaded_at=t,
                                             document_type=types.get(dtype) if dtype else None)
                    files[key] = it
                    Activity.objects.create(project=project, action=Activity.UPLOADED, item=it, item_kind="file", item_name=name, folder_path=folder_name,
                                            actor=uploader, actor_name=uploader.name, actor_email=uploader.email, created_at=t)
                day -= 3

            # Bidders looking at documents: the activity log the seller watches.
            views = [("emma", "msa", 9, Activity.VIEWED, 420), ("emma", "fs", 8, Activity.DOWNLOADED, None), ("daniel", "botany", 6, Activity.VIEWED, 310),
                     ("liam", "fs", 7, Activity.VIEWED, 540), ("liam", "constitution", 5, Activity.DOWNLOADED, None), ("emma", "ceo", 4, Activity.VIEWED, 180),
                     ("liam", "msa", 3, Activity.VIEWED, 260), ("daniel", "loan", 2, Activity.VIEWED, 200)]
            for who, key, d, action, secs in views:
                it, p = files[key], u[who]
                Activity.objects.create(project=project, action=action, item=it, item_kind="file", item_name=it.name, folder_path=it.parent.name,
                                        actor=p, actor_name=p.name, actor_email=p.email, duration_seconds=secs, created_at=ago(d, hours=5))

            # Review assignments and progress.
            for key, who in (("msa", "priya"), ("southern", "priya"), ("fleet", "sara"), ("loan", "sara"), ("ceo", "priya"), ("botany", "sara"),
                             ("melbourne", "sara"), ("constitution", "priya"), ("sha", "priya")):
                Assignment.objects.create(item=files[key], user=u[who], assigned_by=u["james"])
            room = Room(access_for(Membership.objects.get(organization=org, user=u["priya"]), project), Membership.objects.get(organization=org, user=u["priya"]))
            for key in ("msa", "botany", "ceo", "constitution", "sha", "melbourne"):
                self._answer(review, project, room, u["priya"], files[key])
            # Answering marks a review in progress; three are finished.
            Item.objects.filter(pk__in=[files[k].pk for k in ("constitution", "sha", "melbourne")]).update(
                review_status="REVIEWED", reviewed_by=u["priya"], reviewed_at=ago(5))

        # Requests (outside the big transaction: services notify on commit) ----------
        cats = {c.name.lower(): c.id for c in Category.objects.filter(project__isnull=True)}

        def cat(*names):
            # Exact names from Due's shared request categories.
            return [cats[n.lower()] for n in names if n.lower() in cats][:1]

        def ra_for(user):
            m = Membership.objects.get(organization=org, user=user)
            acc = access_for(m, project)
            return RfiAccess(acc, m), Room(acc, m)

        asks = [
            ("emma", "Please confirm whether Pacific Retail Group's consent to the change of control has been sought, and provide any correspondence.", "HIGH", ("Contracts & Agreements",), 9,
             [("priya", "Consent has not yet been sought. The board's strategy is to approach Pacific Retail Group after signing, with the preferred bidder. Draft consent letter to follow.", ["msa"], False),
              ("james", "Internal: do not share the draft consent letter until the preferred bidder is chosen.", [], True)], "IN_PROGRESS"),
            ("emma", "Provide the FY25 management accounts reconciled to the general ledger, with a breakdown of revenue by customer.", "HIGH", ("Financial Information",), 8,
             [("michael", "Uploaded to 02 Financial. Pacific Retail Group is 31% of FY25 revenue and Southern Foods 12%.", ["accounts"], False)], "APPROVED"),
            ("daniel", "Has the lessor of the Port Botany warehouse been asked for consent to the change of control?", "MEDIUM", ("Facilities & Equipment",), 6,
             [("priya", "Not yet. Clause 11 of the lease treats a change of control as an assignment; we plan to seek consent once a preferred bidder is selected.", ["botany"], False)], "COMPLETED"),
            ("emma", "Please provide details of the overtime review under the Enterprise Agreement, including the estimated underpayment and remediation plan.", "HIGH", ("Human Resources",), 4, [], "NOT_STARTED"),
            ("daniel", "List all related-party transactions in FY24 and FY25.", "LOW", ("Financial Statements",), 3,
             [("michael", "There were none apart from director fees disclosed in note 21 of the FY24 financial statements.", ["fs"], False)], "IN_PROGRESS"),
            ("liam", "Please provide the covenant compliance certificates for the CBA facility for the last four quarters.", "MEDIUM", ("Debt & Capital Structure",), 7,
             [("michael", "Certificates for Q1-Q4 FY26 show leverage between 1.4x and 1.7x, well inside the 2.5x covenant. Copies to be uploaded.", ["loan"], False)], "IN_PROGRESS"),
            ("liam", "Are any customer contracts terminable on a change of control apart from Pacific Retail Group?", "HIGH", ("Contracts & Agreements",), 5,
             [("priya", "No. The Southern Foods agreement expressly provides that a change of control is not an assignment (clause 3).", ["southern"], False)], "APPROVED"),
            ("liam", "Provide the insurance claims history for the last five years.", "LOW", ("Risk Management",), 2, [], "NOT_STARTED"),
        ]
        for who, question, prio, words, d, answers, status in asks:
            ra, broom = ra_for(u[who])
            r = rfis.create(ra, u[who], broom, {"question": question, "priority": prio, "category_ids": cat(*words), "due_date": date.today() + timedelta(days=7)})
            type(r).objects.filter(pk=r.pk).update(created_at=ago(d), updated_at=ago(d))
            last = None
            for author, body, docs, private in answers:
                sra, sroom = ra_for(u[author])
                last = rfis.respond(sra, u[author], sroom, r, body, False, private, [files[k].id for k in docs])
                type(last).objects.filter(pk=last.pk).update(created_at=ago(d - 1))
            if status in ("COMPLETED", "APPROVED") and last:
                mra, _ = ra_for(u["james"])
                if status == "APPROVED":
                    rfis.approve(mra, r, last.id)
                else:
                    type(r).objects.filter(pk=r.pk).update(status="COMPLETED")
            ra_m, _ = ra_for(u["james"])
            bidder_team = nb if who in ("emma", "daniel") else hp
            rfis.update(ra_m, u["james"], broom, type(r).objects.get(pk=r.pk), {
                "assignee_ids": [u["sara"].id] if words[0] in ("Human Resources", "Facilities & Equipment") else [u["priya"].id],
                "audience_team_ids": [bidder_team.id],  # the whole bidder team follows its requests
            })

        # Risk register ------------------------------------------------------------
        risks = [
            ("Pacific Retail Group may terminate on change of control", "STRATEGIC", "HIGH", "msa", "james",
             "Clause 14 lets the customer terminate on 60 days' notice after a change of control without consent. The customer is 31% of FY25 revenue.",
             "Seek consent before completion; make consent a condition precedent or price the risk with an earn-out.", Decimal("26000000")),
            ("Possible underpayment of overtime under the Enterprise Agreement", "COMPLIANCE", "HIGH", "ea", "priya",
             "Internal review estimates A$310,000 of underpaid overtime for FY22-FY24, plus interest and possible penalties.",
             "Complete back-payment before completion; specific indemnity from the sellers.", Decimal("650000")),
            ("Port Botany lease: lessor consent needed for change of control", "OPERATIONAL", "MEDIUM", "botany", "sara",
             "A change of control is treated as an assignment needing the lessor's consent; the lease expires November 2027.",
             "Obtain consent as a condition precedent; negotiate option renewal at the same time.", Decimal("2944000")),
            ("CBA facility review event on change of control", "FINANCIAL", "MEDIUM", "loan", "james",
             "The bank may call the A$25m facility within 90 days of a change of control.", "Buyer to refinance at completion.", Decimal("18500000")),
            ("CEO change of control payment and accelerated vesting", "FINANCIAL", "LOW", "ceo", "priya",
             "The CEO can resign with 6 months' pay and all incentives vest.", "Agree a retention arrangement with the buyer before signing.", Decimal("620000")),
            ("Privacy policy out of date; overseas hosting not disclosed in detail", "INFORMATION_SECURITY", "LOW", "privacy", "sara",
             "Policy last reviewed March 2021; customer data is hosted in Singapore.", "Update the policy and run a privacy impact assessment.", None),
        ]
        for i, (event, category, level, key, who, desc, actions, loss) in enumerate(risks):
            risk = Risk.objects.create(project=project, reference=review.next_reference(project), event=event, description=desc, category=category,
                                       risk_level=level, actions=actions, max_possible_loss=loss, max_possible_loss_currency="AUD" if loss else "",
                                       status="IN_PROGRESS" if i < 2 else "OPEN", created_by=u["james"], review_date=date.today() + timedelta(days=10))
            risk.owners.set([u[who]])
            risk.documents.set([files[key]])

        # Tasks ---------------------------------------------------------------------
        mt = Membership.objects.get(organization=org, user=u["james"])
        acc = access_for(mt, project)
        ta, troom = TaskAccess(acc, mt), Room(acc, mt)
        for title, who, status, prio, due, docs in [
            ("Finalise review of material customer contracts", "priya", "IN_PROGRESS", "HIGH", 3, ["msa", "southern"]),
            ("Draft consent request to Pacific Retail Group", "priya", "TODO", "URGENT", 5, ["msa"]),
            ("Quantify overtime underpayment with payroll", "sara", "IN_PROGRESS", "HIGH", 4, ["ea"]),
            ("Review Port Botany lease and prepare consent strategy", "sara", "IN_REVIEW", "MEDIUM", 6, ["botany"]),
            ("Update disclosure letter for material contracts", "james", "TODO", "MEDIUM", 9, ["disclosure"]),
            ("Answer outstanding bidder requests", "priya", "TODO", "HIGH", 2, []),
            ("Confirm insurance schedule with broker", "sara", "DONE", "LOW", -2, ["insurance"]),
        ]:
            start = status if status in ("TODO", "IN_PROGRESS") else "IN_PROGRESS"
            task = tasks.create(ta, troom, u["james"], {"title": title, "assignee_ids": [u[who].id], "status": start, "priority": prio,
                                                         "due_date": (date.today() + timedelta(days=due)).isoformat(), "document_ids": [files[k].id for k in docs]})
            if status != start:
                tasks.move(ta, u["james"], task, status)

        # Parties to the deal --------------------------------------------------------
        for name, kind, region, extra in [
            (TARGET, "ORGANIZATION", "AU", {"abn": "51612448903", "company_number": "612 448 903", "reg_address": "Level 9, 1 Bligh Street, Sydney NSW 2000"}),
            ("Coastal Freight Operations Pty Ltd", "ORGANIZATION", "AU", {"abn": "38604117255", "company_number": "604 117 255"}),
            ("Pacific Retail Group Ltd", "ORGANIZATION", "AU", {"abn": "77004321882"}),
            ("Northbridge Capital Fund III LP", "ORGANIZATION", "OTHER", {"reg_address": "190 Elgin Avenue, George Town, Grand Cayman"}),
            ("Michael Torres", "PERSON", "AU", {"title": "Chief Executive Officer"}),
        ]:
            Entity.objects.create(project=project, name=name, kind=kind, region=region, created_by=owner, **extra)

        # Knowledge and vendors (for trying the questionnaire flow) ---------------------
        if not QuestionnaireSet.objects.filter(organization=org, name="Modern Slavery Supplier Questionnaire").exists():
            qs = QuestionnaireSet.objects.create(organization=org, name="Modern Slavery Supplier Questionnaire", created_by=owner,
                                                 description="Annual questionnaire under the Modern Slavery Act 2018 (Cth).", questions=[
                {"question": q, "details": d, "category": c, "priority": p} for q, d, c, p in [
                    ("Do you have a written modern slavery policy?", "Attach the policy.", "Policy", "HIGH"),
                    ("Who in your organization is responsible for modern slavery risk?", "Name and role.", "Governance", "MEDIUM"),
                    ("Have you mapped your tier-one suppliers by country?", "", "Supply chain", "HIGH"),
                    ("Do you audit high-risk suppliers? How often?", "Name the audit firm.", "Audits", "MEDIUM"),
                    ("Do workers have access to an anonymous grievance mechanism?", "", "Remediation", "MEDIUM"),
                    ("Have you identified any instances of forced labour in the last 2 years?", "If yes, describe the remediation.", "Remediation", "HIGH"),
                ]])
            qs.owners.set([owner])
        for name, email, cat_, risk in [("Logistix Cloud Pte Ltd", "compliance@logistixcloud.example", "IT services", "MEDIUM"),
                                        ("TruckLease Australia Pty Ltd", "contracts@trucklease.example", "Fleet leasing", "LOW"),
                                        ("Pacific Pallets Co", "admin@pacificpallets.example", "Packaging", "HIGH")]:
            Vendor.objects.get_or_create(organization=org, name=name, defaults={"email": email, "category": cat_, "risk_level": risk, "contact_person": "Compliance team", "created_by": owner})

    def _answer(self, review, project, room, user, item):
        """Answer the first few yes/no and choice questions of a document's checklist.

        Questions that Due's risk rules watch are left alone: made-up answers there would
        suggest made-up risks ("missing pages" on every document)."""
        sections, questions = review.checklist(project, item)
        watched = {c.get("question_id") for k in review.key_issues_for(project.organization_id, item) for c in k.conditions}
        done = 0
        for sec in sections:
            if sec.get("kind") == "key_issues":
                continue
            for inp in sec.get("inputs", []):
                q = questions.get(inp.get("question_id"))
                if not q or done >= 8 or q["id"] in watched:
                    continue
                if q["type"] == "BOOL":
                    value = done % 3 != 2
                elif q["type"] == "SINGLE_CHOICE" and q["choices"]:
                    value = q["choices"][0]["id"]
                else:
                    continue
                try:
                    review.set_answer(project=project, item=item, room=room, user=user, question_id=q["id"], row="", value=value)
                    done += 1
                except Exception:  # noqa: BLE001  (a question this document can't take is skipped)
                    continue
