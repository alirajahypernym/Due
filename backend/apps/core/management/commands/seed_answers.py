"""Fill the demo projects' reviews and project details with plausible
answers, so reports read like real ones. DEBUG only; run after seed_demo.
Existing answers are never overwritten."""

import random

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.dataroom.models import Item
from apps.projects.models import Project
from apps.reports.services import _questions_for, detail_templates
from apps.review.models import FormValue, QuestionType, Scope
from apps.review.services import templates_for_item

DEMO = ("Project Borealis", "Helios IPO readiness", "Supplier audit FY26")
COMPANIES = ["Northwind Holdings Pty Ltd", "Aurora Capital Partners", "Kestrel Logistics Ltd", "Meridian Health Group", "Halcyon Energy Pty Ltd"]
PEOPLE = ["Priya Natarajan", "James O'Connell", "Mei Lin Zhou", "Tom Hargreaves", "Amara Okafor"]
SHORT = ["Clause 14.2", "Consent of the counterparty", "New South Wales", "12 months' notice", "Schedule 3", "Not material", "Annually, by 30 June"]
LONG = [
    "The agreement may be terminated by either party on 90 days' written notice. A change of control of the company requires the counterparty's prior written consent, which may not be unreasonably withheld.",
    "Liability is capped at the fees paid in the preceding 12 months, excluding liability for fraud, wilful misconduct and breach of confidentiality.",
    "The counterparty holds a first-ranking security interest over the equipment until the purchase price is paid in full.",
    "No material issues were identified. The document is on standard terms and is consistent with the company's other arrangements of this kind.",
    "Assignment requires prior written consent. The agreement is governed by the laws of New South Wales and disputes go to expedited arbitration.",
]


def value_for(q, rnd: random.Random, rows: list[str] | None = None):
    t, text = q.type, q.text.lower()
    if t == QuestionType.BOOL:
        return rnd.random() < 0.6
    if t == QuestionType.DATE:
        return f"20{rnd.randint(19, 26)}-{rnd.randint(1, 12):02d}-{rnd.randint(1, 28):02d}"
    if t == QuestionType.NUMBER:
        return str(rnd.choice([2, 3, 5, 12, 24, 36, 90]))
    if t == QuestionType.CURRENCY:
        return {"amount": str(rnd.choice([250000, 1200000, 4500000, 18000000])), "currency": "AUD"}
    if t in (QuestionType.SINGLE_CHOICE, QuestionType.MULTI_CHOICES):
        names = [c.name for c in q.choices.all() if not c.other]
        if not names:
            return None
        return rnd.choice(names) if t == QuestionType.SINGLE_CHOICE else rnd.sample(names, min(2, len(names)))
    if t == QuestionType.LONG_TEXT:
        return rnd.choice(LONG)
    if t in (QuestionType.SHORT_TEXT, QuestionType.ENTITY, QuestionType.ADDRESS):
        if t == QuestionType.ADDRESS or "address" in text:
            return "Level 12, 1 Martin Place, Sydney NSW 2000"
        if any(w in text for w in ("name of", "company", "party", "parties", "entity", "lender", "landlord", "tenant", "employer", "supplier", "customer")):
            return rnd.choice(COMPANIES)
        if any(w in text for w in ("director", "person", "employee", "officer", "signator")):
            return rnd.choice(PEOPLE)
        return rnd.choice(SHORT)
    return None


class Command(BaseCommand):
    help = "Answer the demo projects' reviews and project details (DEBUG only)."

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("seed_answers only runs with DJANGO_DEBUG=true.")
        from apps.dataroom.room import Room
        from apps.orgs.models import Membership
        from apps.projects.access import access_for

        rnd = random.Random(7)
        total = 0
        for project in Project.objects.filter(name__in=DEMO):
            owner = project.created_by if hasattr(project, "created_by") and project.created_by_id else None
            m = Membership.objects.filter(organization=project.organization, role="OWNER").select_related("user").first()
            user = owner or m.user
            room = Room(access_for(m, project), m)
            have = set(FormValue.objects.filter(project=project).values_list("item_id", "row", "question_id"))

            def put(item, q, row="", _rows=None):
                nonlocal total
                if (item.id if item else None, row, q.id) in have:
                    return
                if q.type == QuestionType.COLLECTION:
                    rows = [f"r{rnd.randint(1000, 9999)}" for _ in range(rnd.randint(2, 3))]
                    FormValue.objects.create(project=project, item=item, row=row, question=q, value=rows, user=user)
                    total += 1
                    for r in rows:
                        for ci in q.items.select_related("question").all():
                            v = value_for(ci.question, rnd)
                            if v is not None:
                                FormValue.objects.create(project=project, item=item, row=r, question=ci.question, value=v, user=user)
                                total += 1
                    return
                v = value_for(q, rnd)
                if v is not None:
                    FormValue.objects.create(project=project, item=item, row=row, question=q, value=v, user=user)
                    total += 1

            files = [i for i in room.items.values() if i.kind == Item.FILE and i.review_status in ("REVIEWED", "IN_PROGRESS")]
            for f in files:
                templates = templates_for_item(project, f)
                qs = _questions_for(templates)
                share = 1.0 if f.review_status == "REVIEWED" else 0.5
                for q in qs.values():
                    if q.scope == Scope.DOCUMENT_REVIEW and q.type not in (QuestionType.DOCUMENT, QuestionType.FILE) and rnd.random() < share:
                        if not any(ci.question_id == q.id for c in qs.values() for ci in c.items.all()):
                            put(f, q)
            qs = _questions_for(detail_templates(room))
            for q in qs.values():
                if q.scope != Scope.DOCUMENT_REVIEW and q.type not in (QuestionType.DOCUMENT, QuestionType.FILE):
                    put(None, q)
        self.stdout.write(self.style.SUCCESS(f"Answered {total} questions across the demo projects."))
