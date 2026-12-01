"""Copy the production v0.0.28 database into this one.

    manage.py migrate_legacy                      # everything, using LEGACY_DATABASE_URL
    manage.py migrate_legacy --dry-run            # do it all, then roll back
    manage.py migrate_legacy --org <id>           # one organization (rehearsals)
    manage.py migrate_legacy --steps users,organizations
    manage.py migrate_legacy --stripe-sync        # then read each subscription from Stripe

Safe to run again: rows already here are skipped. The report (also written
to --report) counts every step and lists rows that need a person to look."""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.legacy.migrator import Migrator, Report


class Rollback(Exception):
    pass


class Command(BaseCommand):
    help = "Copy the legacy (v0.0.28) database into this one, keeping ids."

    def add_arguments(self, parser):
        parser.add_argument("--source", default=None, help="Legacy database URL (default LEGACY_DATABASE_URL).")
        parser.add_argument("--org", default=None, help="Only this organization id.")
        parser.add_argument("--steps", default=None, help="Comma-separated steps (default: all).")
        parser.add_argument("--dry-run", action="store_true", help="Run every step, then roll everything back.")
        parser.add_argument("--report", default=None, help="Also write the report to this file.")
        parser.add_argument("--stripe-sync", action="store_true", help="Read migrated subscriptions from Stripe.")

    def handle(self, *args, **o):
        dsn = o["source"] or settings.LEGACY_DATABASE_URL
        if not dsn:
            raise CommandError("Set LEGACY_DATABASE_URL or pass --source.")
        steps = o["steps"].split(",") if o["steps"] else None
        unknown = [s for s in steps or [] if s not in Migrator.STEPS]
        if unknown:
            raise CommandError(f"Unknown steps: {', '.join(unknown)}. Steps: {', '.join(Migrator.STEPS)}")
        report = Report()
        try:
            with transaction.atomic():
                with Migrator(dsn, report, only_org=o["org"]) as m:
                    m.run(steps)
                    if o["stripe_sync"]:
                        from apps.legacy.stripe_sync import sync

                        sync(m.rows, report)
                if o["dry_run"]:
                    raise Rollback
        except Rollback:
            report.flag("dry run", "everything above was rolled back")
        text = report.as_text()
        self.stdout.write(text)
        if o["report"]:
            with open(o["report"], "w") as f:
                f.write(text + "\n")
