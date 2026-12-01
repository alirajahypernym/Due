from django.core.management.base import BaseCommand

from apps.dataroom.storage import ensure_bucket


class Command(BaseCommand):
    help = "Create the object storage bucket and its CORS rule if missing."

    def handle(self, *args, **opts):
        from apps.dataroom.storage import bucket, client

        ensure_bucket()
        try:
            client().get_bucket_cors(Bucket=bucket())
        except Exception as e:  # noqa: BLE001
            # Without CORS the browser can't upload; say so loudly in the deploy log.
            self.stderr.write(f"WARNING: the bucket has no CORS rule, so uploads from the browser will fail ({e}).")
            return
        self.stdout.write(self.style.SUCCESS("Storage ready"))
