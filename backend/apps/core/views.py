from django.db import connection
from django.http import JsonResponse


def healthz(request):
    """Liveness and database check. Never returns dependency error strings."""
    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        ok = True
    except Exception:  # noqa: BLE001
        ok = False
    return JsonResponse({"ok": ok}, status=200 if ok else 503)
