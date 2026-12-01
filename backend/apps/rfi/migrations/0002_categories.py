from django.db import migrations

from apps.rfi.migrations_seed import load_categories


class Migration(migrations.Migration):
    dependencies = [("rfi", "0001_initial")]
    operations = [migrations.RunPython(load_categories, migrations.RunPython.noop)]
