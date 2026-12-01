"""Copy the files migrated rows point at from the legacy bucket.

    manage.py relocate_objects                # uses LEGACY_S3_* settings
    manage.py relocate_objects --workers 32
    manage.py relocate_objects --questionnaires-only

Run after migrate_legacy; safe to run again."""

from django.core.management.base import BaseCommand

from apps.legacy.migrator import Report
from apps.legacy.relocate import read_questionnaires, relocate


class Command(BaseCommand):
    help = "Copy legacy S3 objects into this platform's bucket (keys kept)."

    def add_arguments(self, parser):
        parser.add_argument("--workers", type=int, default=16)
        parser.add_argument("--limit", type=int, default=None, help="Only the first N objects (rehearsals).")
        parser.add_argument("--questionnaires-only", action="store_true")
        parser.add_argument("--report", default=None)

    def handle(self, *args, **o):
        report = Report()
        if o["questionnaires_only"]:
            read_questionnaires(report)
        else:
            relocate(report, workers=o["workers"], limit=o["limit"])
        text = report.as_text()
        self.stdout.write(text)
        if o["report"]:
            with open(o["report"], "w") as f:
                f.write(text + "\n")
