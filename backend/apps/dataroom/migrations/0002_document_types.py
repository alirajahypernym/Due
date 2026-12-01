"""Production's 54 document types, with their production ids, so migrated
files keep their types. Idempotent: existing rows are left as they are."""

import json
from pathlib import Path

from django.db import migrations


def load(apps, schema_editor):
    DocumentType = apps.get_model("dataroom", "DocumentType")
    rows = json.loads((Path(__file__).resolve().parent.parent / "fixtures" / "document_types.json").read_text())
    for r in rows:
        DocumentType.objects.get_or_create(id=r["id"], defaults={"name": r["name"], "display_name": r["display_name"]})


class Migration(migrations.Migration):
    dependencies = [("dataroom", "0001_initial")]
    operations = [migrations.RunPython(load, migrations.RunPython.noop)]
