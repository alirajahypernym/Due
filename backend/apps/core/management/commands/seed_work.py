"""Seed the demo projects with tasks, a few notifications, and a
questionnaire set, so the phase 6 screens look lived-in. DEBUG only; run
after seed_demo. Projects that already have tasks are left alone."""

import datetime
import random

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.dataroom.models import Item
from apps.knowledge.models import QuestionnaireSet
from apps.notifications.models import Notification
from apps.projects.models import Project, TeamMember
from apps.tasks.models import Task, TaskComment, TaskCounter, TaskEvent

from .seed_answers import DEMO

TASKS = [
    ("Collect signed copies of every customer contract", "HIGH", "IN_PROGRESS"),
    ("Confirm change-of-control consents with top 10 customers", "URGENT", "TODO"),
    ("Reconcile the share register with ASIC extracts", "MEDIUM", "IN_REVIEW"),
    ("Chase the lessor for the Parramatta lease variation", "MEDIUM", "TODO"),
    ("Summarise employment terms for key staff", "LOW", "DONE"),
    ("Review the security interests on the PPSR search", "HIGH", "IN_PROGRESS"),
    ("Draft the disclosure letter outline", "MEDIUM", "TODO"),
    ("Check IP assignment from founders", "HIGH", "IN_REVIEW"),
    ("Book the management Q&A session", "LOW", "DONE"),
    ("Close out open requests on the tax returns", "MEDIUM", "IN_PROGRESS"),
]
COMMENTS = ["Waiting on the counterparty, chased again this morning.", "Uploaded the first batch to the data room.", "Two of these need a closer look before we sign off.", "Done on my side, ready for review."]


class Command(BaseCommand):
    help = "Seed demo tasks, notifications and a questionnaire set (DEBUG only)."

    def handle(self, *args, **opts):
        if not settings.DEBUG:
            raise CommandError("seed_work only runs with DEBUG on.")
        rnd = random.Random(6)
        today = timezone.localdate()
        made = 0
        for project in Project.objects.filter(name__in=DEMO):
            if Task.objects.filter(project=project).exists():
                continue
            people = list(TeamMember.objects.filter(team__project=project, team__deleted_at__isnull=True).values_list("user_id", flat=True).distinct())
            owner = project.organization.owner
            people = people or [owner.id]
            files = list(Item.objects.filter(project=project, kind=Item.FILE, deleted_at__isnull=True).values_list("id", flat=True)[:30])
            pos = {}
            for n, (title, pri, status) in enumerate(TASKS, start=1):
                created = timezone.now() - datetime.timedelta(days=rnd.randint(3, 40))
                due = today + datetime.timedelta(days=rnd.randint(-6, 21)) if rnd.random() < 0.8 else None
                pos[status] = pos.get(status, 0) + 1
                t = Task.objects.create(project=project, number=n, title=title, priority=pri, status=status, due_date=due, position=pos[status],
                                        created_by=owner, created_at=created, description="", approved_by=owner if status == "DONE" else None,
                                        approved_at=timezone.now() if status == "DONE" else None)
                who = rnd.sample(people, k=min(len(people), rnd.choice([1, 1, 2])))
                t.assignees.set(who)
                t.followers.set(set(who) | {owner.id})
                if files and rnd.random() < 0.6:
                    t.documents.set(rnd.sample(files, k=min(len(files), rnd.randint(1, 3))))
                TaskEvent.objects.create(task=t, actor=owner, kind="created", created_at=created)
                for c in rnd.sample(COMMENTS, k=rnd.randint(0, 2)):
                    TaskComment.objects.create(task=t, author_id=rnd.choice(people), body=c, created_at=created + datetime.timedelta(days=1))
                made += 1
            TaskCounter.objects.update_or_create(project=project, defaults={"last": len(TASKS)})
            for t in Task.objects.filter(project=project, assignees=owner)[:3]:
                Notification.objects.create(user=owner, organization=project.organization, project=project, actor=owner if len(people) == 1 else None,
                                            kind="task.assigned", title=f"Task #{t.number} is assigned to you", body=t.title,
                                            url=f"/projects/{project.slug}/tasks?open={t.number}")
            org = project.organization
            if not QuestionnaireSet.objects.filter(organization=org).exists():
                qs = QuestionnaireSet.objects.create(organization=org, name="Modern slavery supplier questionnaire", created_by=owner,
                                                     description="Annual supplier self-assessment under the Modern Slavery Act.",
                                                     review_date=today + datetime.timedelta(days=60), version=2, source_name="saq-2026.xlsx",
                                                     questions=[
                                                         {"question": "Do you have a published modern slavery policy?", "details": "Attach the current version.", "category": "Legal & Regulatory", "priority": "HIGH"},
                                                         {"question": "How do you assess modern slavery risk in your own supply chain?", "details": "", "category": "Operations", "priority": "HIGH"},
                                                         {"question": "Have any instances of forced labour been identified in the last 24 months?", "details": "", "category": "ESG (Environmental, Social & Governance)", "priority": "MEDIUM"},
                                                         {"question": "Who is accountable for modern slavery compliance?", "details": "Name and role.", "category": "Human Resources", "priority": "LOW"},
                                                     ])
                qs.owners.add(owner)
        self.stdout.write(self.style.SUCCESS(f"Seeded {made} tasks"))
