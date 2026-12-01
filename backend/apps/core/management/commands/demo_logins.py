"""Bring the demo accounts' sign-ins in line with apps/core/demo.py: role-based emails,
first names, and one shared password (DEV_SEED_PASSWORD).

Safe to run on every start: accounts already up to date are left alone, and a password
is only reset when it differs. Data (projects, files, requests, history) is untouched;
only the people's email, name and password change. Refuses to run unless DEBUG is on or
SEED_DEMO=true."""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.core import demo


class Command(BaseCommand):
    help = "Rename the demo accounts to their role-based logins and shared password."

    def handle(self, *args, **opts):
        import environ

        from apps.accounts.models import User
        from apps.dataroom.models import Activity
        from apps.rfi.models import Vendor

        env = environ.Env()
        if not settings.DEBUG and not env.bool("SEED_DEMO", default=False):
            raise CommandError("demo_logins only runs with DJANGO_DEBUG=true or SEED_DEMO=true.")
        password = env("DEV_SEED_PASSWORD", default=None)

        changed = []
        with transaction.atomic():
            for new_email, new_name, old in demo.ACCOUNTS.values():
                user = User.objects.filter(email__iexact=new_email).first() or User.objects.filter(email__in=old).first()
                if user is None:
                    continue  # not in this demo (e.g. the vendor before anyone invited one)
                dirty = False
                if user.email != new_email:
                    Activity.objects.filter(actor=user).update(actor_email=new_email)
                    Vendor.objects.filter(email__iexact=user.email).update(email=new_email)
                    changed.append(f"{user.email} -> {new_email}")
                    user.email, dirty = new_email, True
                if user.name != new_name:
                    Activity.objects.filter(actor=user).update(actor_name=new_name)
                    user.name, dirty = new_name, True
                if password and not user.check_password(password):
                    user.set_password(password)
                    dirty = True
                if dirty:
                    user.save()
        for c in changed:
            self.stdout.write(f"Demo login renamed: {c}")
        self.stdout.write(self.style.SUCCESS("Demo logins up to date"))
