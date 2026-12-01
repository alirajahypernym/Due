"""Local development data: a verified demo owner, a teammate, a client and two
projects. Credentials come from DEV_SEED_EMAIL / DEV_SEED_PASSWORD in .env.
Refuses to run unless DEBUG is on, or SEED_DEMO=true for a hosted demo."""

from datetime import date, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.accounts.models import NotificationSettings, User
from apps.core import demo
from apps.orgs.models import Membership, Organization, Role
from apps.orgs.services import create_organization
from apps.projects.models import Team, TeamMember
from apps.projects.services import create_project


class Command(BaseCommand):
    help = "Create local demo data (DEBUG only)."

    def handle(self, *args, **opts):
        import environ

        env = environ.Env()
        # A hosted demo (the free Render set-up) opts in with SEED_DEMO=true.
        if not settings.DEBUG and not env.bool("SEED_DEMO", default=False):
            raise CommandError("seed_dev only runs with DJANGO_DEBUG=true or SEED_DEMO=true.")
        email = env("DEV_SEED_EMAIL", default=demo.email("ali"))
        password = env("DEV_SEED_PASSWORD", default=None)
        if not password:
            raise CommandError("Set DEV_SEED_PASSWORD in backend/.env first.")

        def person(email, name):
            user, created = User.objects.get_or_create(
                email=email, defaults={"name": name, "email_verified_at": timezone.now()}
            )
            if created:
                user.set_password(password)
                user.save()
                NotificationSettings.objects.get_or_create(user=user)
            return user

        from apps.dataroom.storage import ensure_bucket

        try:
            ensure_bucket()
        except Exception as e:  # noqa: BLE001  (a hosted demo may get its bucket keys later)
            self.stderr.write(f"Storage isn't reachable yet ({e}); creating the demo data anyway.")
        owner = person(email, demo.name("ali"))
        sara = person(demo.email("sara"), demo.name("sara"))
        client = person(demo.email("daniel"), demo.name("daniel"))

        org = Organization.objects.filter(owner=owner).first() or create_organization(user=owner, name="Metis Legal")
        Membership.objects.get_or_create(organization=org, user=sara, defaults={"role": Role.MEMBER})
        Membership.objects.get_or_create(organization=org, user=client, defaults={"role": Role.CLIENT})

        if not org.projects.exists():
            atlas = create_project(
                organization=org, creator=owner, name="Project Atlas", kind="MA",
                description="Share sale of a regional freight forwarder. Sell-side data room and buyer review.",
                target_date=date.today() + timedelta(days=9),
            )
            TeamMember.objects.get_or_create(team=atlas.teams.get(is_managers=True), user=sara)
            TeamMember.objects.get_or_create(team=atlas.teams.get(name="Buy-side"), user=client)
            create_project(
                organization=org, creator=owner, name="Supplier audit FY26", kind="SEND_QUESTIONNAIRE",
                target_date=date.today() + timedelta(days=30),
            )
        self.stdout.write(self.style.SUCCESS(f"Seeded {org.name} for {owner.email}"))
