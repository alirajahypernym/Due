"""Local demo history for the dashboard: four projects with 12 weeks of
uploads, reviews, requests, approvals and risks. DEBUG only; run seed_dev
first. Safe to re-run: projects that already have requests are skipped."""

import random
from datetime import date, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.core import demo
from apps.accounts.models import User
from apps.dataroom import storage
from apps.dataroom.models import Activity, Assignment, DocumentType, Item
from apps.orgs.models import Organization
from apps.projects.models import Project, TeamMember
from apps.projects.services import create_project
from apps.review.models import Risk, RiskCounter
from apps.rfi.models import Category, Counter, Response, Rfi, Vendor

QUESTIONS = [
    "Provide the audited financial statements for the last three years", "List all material customer contracts with annual value over $250k",
    "Confirm whether any change-of-control clauses apply to key contracts", "Provide the cap table and all share option agreements",
    "List current and threatened litigation with estimated exposure", "Provide copies of all property leases and licences",
    "Confirm the status of all registered trademarks and patents", "Provide employment contracts for the executive team",
    "Describe any related-party transactions in the last 24 months", "Provide the tax returns and any open ATO correspondence",
    "List IT systems, licences and any known security incidents", "Provide insurance policies and claims history",
    "Confirm compliance with modern slavery reporting obligations", "Provide the board minutes for the last two years",
    "List all debt facilities, guarantees and security interests", "Provide supplier contracts with exclusivity terms",
    "Describe the environmental permits held and any breaches", "Provide the data protection policy and breach register",
    "Confirm any government grants and their repayment conditions", "Provide the WHS incident register for the last three years",
]
RISKS = [
    ("Change of control triggers renegotiation", "OPERATIONAL", "MEDIUM"), ("Key customer concentration above 40% of revenue", "FINANCIAL", "HIGH"),
    ("Unregistered trademark in a core market", "COMPLIANCE", "LOW"), ("Lease expires before completion", "OPERATIONAL", "MEDIUM"),
    ("Open tax audit for FY23", "FINANCIAL", "HIGH"), ("Legacy system without vendor support", "INFORMATION_SECURITY", "MEDIUM"),
    ("Founder holds IP personally", "STRATEGIC", "HIGH"), ("Unsigned supplier agreements", "COMPLIANCE", "LOW"),
    ("Pending employment claim", "OTHER", "LOW"), ("Exclusivity clause limits expansion", "STRATEGIC", "MEDIUM"),
]
FILES = [
    ("Audited accounts FY24.pdf", "Financial statement"), ("Audited accounts FY25.pdf", "Financial statement"), ("Constitution.pdf", "Constitution"),
    ("Board minutes 2025.pdf", "Board minutes"), ("Northwind supply agreement.pdf", "Vendor Supplier Contract"), ("Head office lease.pdf", "Property Lease"),
    ("Contoso MSA.pdf", "Customer Contract"), ("Loan facility.pdf", "Loan Agreement"), ("CEO employment agreement.pdf", "Key Employee/Executive Employment Agreement"),
    ("Shareholders agreement.pdf", "Shareholders Agreement"), ("NDA - Fabrikam.pdf", "Nondisclosure Agreement (NDA)"), ("Tax return FY24.pdf", "Income tax return"),
    ("IP assignment deed.pdf", "Assignment Deed"), ("Warehouse lease.pdf", "Property Lease"), ("Distribution agreement.pdf", "Customer Contract"),
]


def ago(days, hours=0):
    return timezone.now() - timedelta(days=days, hours=hours)


class Command(BaseCommand):
    help = "Create demo history for the dashboard (DEBUG only)."

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("seed_demo only runs with DJANGO_DEBUG=true.")
        rnd = random.Random(26)
        owner = User.objects.filter(email=demo.email("ali")).first()
        if not owner:
            raise CommandError("Run seed_dev first.")
        org = Organization.objects.filter(owner=owner).first()
        sara = User.objects.get(email=demo.email("sara"))
        client = User.objects.get(email=demo.email("daniel"))
        storage.ensure_bucket()

        specs = [
            ("Project Atlas", "MA", 9), ("Project Borealis", "MA", 24), ("Helios IPO readiness", "BLANK", 41), ("Supplier audit FY26", "SEND_QUESTIONNAIRE", 30),
        ]
        cats = list(Category.objects.filter(parent__isnull=False, project__isnull=True))
        vendors = []
        for name, email, risk in [("Northwind Freight", "ops@northwind.example", "MEDIUM"), ("Contoso Packaging", "esg@contoso.example", "LOW"), ("Fabrikam Metals", "compliance@fabrikam.example", "HIGH")]:
            v, _ = Vendor.objects.get_or_create(organization=org, name=name, defaults={"email": email, "risk_level": risk, "created_by": owner, "category": "Logistics"})
            vendors.append(v)

        for name, kind, target in specs:
            p = Project.objects.filter(organization=org, name=name).first() or create_project(organization=org, creator=owner, name=name, kind=kind)
            p.target_date = date.today() + timedelta(days=target)
            p.save(update_fields=["target_date"])
            mgr = p.teams.get(is_managers=True)
            TeamMember.objects.get_or_create(team=mgr, user=sara)
            buy = p.teams.filter(name="Buy-side").first()
            if buy:
                TeamMember.objects.get_or_create(team=buy, user=client)
            if Rfi.objects.filter(project=p).exists():
                self.stdout.write(f"{name}: already has history, skipped")
                continue
            self.seed_project(p, owner, sara, client, cats, vendors if kind == "SEND_QUESTIONNAIRE" else [], rnd)
            self.stdout.write(self.style.SUCCESS(f"{name}: seeded"))

    def seed_project(self, p, owner, sara, client, cats, vendors, rnd):
        types = {t.display_name: t for t in DocumentType.objects.all()}
        folders = {}
        for fname in ["1. Corporate", "2. Finance", "3. Commercial", "4. People", "5. Property"]:
            folders[fname] = Item.objects.get_or_create(project=p, parent=None, kind=Item.FOLDER, name=fname, defaults={"created_by": owner})[0]
        files = rnd.sample(FILES, k=rnd.randint(9, len(FILES)))
        body = b"Demo document. Upload a real PDF to see it here."
        for i, (fname, tname) in enumerate(files):
            when = ago(rnd.randint(2, 82), rnd.randint(0, 20))
            folder = list(folders.values())[i % len(folders)]
            key = f"{p.organization_id}/dataroom/{p.id}/demo-{i}.txt"
            try:
                storage.client().put_object(Bucket=storage.bucket(), Key=key, Body=body, ContentType="text/plain")
            except Exception:  # noqa: BLE001
                pass
            status = rnd.choices(["REVIEWED", "IN_PROGRESS", "TO_REVIEW"], weights=[5, 3, 3])[0]
            it = Item.objects.create(
                project=p, parent=folder, kind=Item.FILE, name=fname, created_by=rnd.choice([owner, sara]),
                object_key=key, size=len(body), content_type="text/plain", uploaded_by=owner, uploaded_at=when,
                created_at=when, updated_at=when, document_type=types.get(tname), review_status=status,
                reviewed_by=sara if status == "REVIEWED" else None,
                reviewed_at=when + timedelta(days=rnd.randint(1, 12)) if status == "REVIEWED" else None,
            )
            if it.reviewed_at and it.reviewed_at > timezone.now():
                it.reviewed_at = timezone.now() - timedelta(hours=3)
                it.save(update_fields=["reviewed_at"])
            Activity.objects.create(project=p, action="uploaded", item=it, item_kind="file", item_name=it.name, folder_path=folder.name, actor=owner, actor_name=owner.name, actor_email=owner.email, created_at=when)
            if status != "REVIEWED" and rnd.random() < 0.5:
                Assignment.objects.get_or_create(item=it, user=owner, defaults={"assigned_by": sara})

        n = rnd.randint(12, 20)
        counter, _ = Counter.objects.get_or_create(project=p)
        sell = p.teams.filter(name="Sell-side").first()
        for i, q in enumerate(rnd.sample(QUESTIONS, k=n), start=1):
            created = ago(rnd.randint(3, 84), rnd.randint(0, 20))
            status = rnd.choices(["APPROVED", "COMPLETED", "IN_PROGRESS", "NOT_STARTED"], weights=[6, 2, 4, 4])[0]
            due = date.today() + timedelta(days=rnd.randint(-10, 28))
            r = Rfi.objects.create(
                project=p, number=i, question=q, priority=rnd.choice(["HIGH", "MEDIUM", "LOW", ""]), status=status,
                due_date=due if status != "APPROVED" else None, created_by=rnd.choice([owner, sara]), created_at=created,
                vendor=rnd.choice(vendors) if vendors else None,
            )
            r.categories.set(rnd.sample(cats, k=1))
            r.assignees.set(rnd.sample([owner, sara], k=rnd.randint(1, 2)))
            if sell:
                r.audience.add(sell)
            if status != "NOT_STARTED":
                ans = Response.objects.create(rfi=r, author=sara, body="Uploaded to the data room; see the linked folder.", created_at=created + timedelta(days=rnd.randint(1, 6)))
                if status == "APPROVED":
                    r.accepted_answer = ans
                    r.approved_at = min(ans.created_at + timedelta(days=rnd.randint(1, 5)), timezone.now() - timedelta(hours=2))
                    if vendors:
                        r.meets_criteria = rnd.choice(["YES", "YES", "PARTIALLY", "NO"])
                        r.weight = rnd.choice([1, 1, 2])
                    r.save()
            Rfi.objects.filter(pk=r.pk).update(created_at=created, updated_at=max(created, r.approved_at or created))
        counter.last = n
        counter.save()

        rc, _ = RiskCounter.objects.get_or_create(project=p)
        for i, (event, cat, level) in enumerate(rnd.sample(RISKS, k=rnd.randint(4, 8)), start=1):
            created = ago(rnd.randint(2, 80))
            k = Risk.objects.create(
                project=p, reference=i, event=event, category=cat, risk_level=level,
                status=rnd.choices(["OPEN", "IN_PROGRESS", "CLOSED"], weights=[5, 3, 2])[0],
                review_date=date.today() + timedelta(days=rnd.randint(-3, 35)), created_by=owner,
            )
            Risk.objects.filter(pk=k.pk).update(created_at=created)
            k.owners.set([rnd.choice([owner, sara])])
        rc.last = 10
        rc.save()
