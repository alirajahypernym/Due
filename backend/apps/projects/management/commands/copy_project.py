from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import User
from apps.orgs.models import Organization
from apps.projects.copy import copy_project
from apps.projects.models import Project


class Command(BaseCommand):
    help = 'Copy a project into another organization (legacy MigrateProject). Pass values with "=" (ids can start with "-"): --to-org=<id>.'

    def add_arguments(self, parser):
        parser.add_argument("--project", required=True, help="project id or slug")
        parser.add_argument("--to-org", required=True, help="organization id")
        parser.add_argument("--as", dest="actor", required=True, help="email of the person who becomes the copy's manager")

    def handle(self, *args, **o):
        project = Project.objects.filter(id=o["project"]).first() or Project.objects.filter(slug=o["project"]).first()
        org = Organization.objects.filter(id=o["to_org"]).first()
        actor = User.objects.filter(email__iexact=o["actor"]).first()
        if not (project and org and actor):
            raise CommandError("Project, organization or person not found.")
        if not actor.memberships.filter(organization=org).exists():
            raise CommandError("That person isn't a member of the target organization.")
        new = copy_project(project, org, actor)
        self.stdout.write(self.style.SUCCESS(f"Copied to {org.name}: /projects/{new.slug}"))
