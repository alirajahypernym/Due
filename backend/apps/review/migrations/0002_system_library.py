"""Due's built-in library: 2,302 questions, 60 templates, 86 key-issue rules
and 15 report chapters, exported from the live app."""

from django.db import migrations


def load(apps, schema_editor):
    from apps.review.library import load as load_library

    load_library(apps)


class Migration(migrations.Migration):
    dependencies = [("review", "0001_initial"), ("dataroom", "0002_document_types")]
    operations = [migrations.RunPython(load, migrations.RunPython.noop)]
