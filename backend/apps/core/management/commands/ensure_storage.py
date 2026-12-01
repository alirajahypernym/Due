from django.core.management.base import BaseCommand

from apps.dataroom.storage import ensure_bucket


class Command(BaseCommand):
    help = "Create the object storage bucket and its CORS rule if missing."

    def handle(self, *args, **opts):
        ensure_bucket()
        self.stdout.write(self.style.SUCCESS("Storage ready"))
