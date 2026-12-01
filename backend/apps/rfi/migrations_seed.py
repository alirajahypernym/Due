import json
from pathlib import Path


def load_categories(apps, schema_editor):
    Category = apps.get_model("rfi", "Category")
    rows = json.loads((Path(__file__).resolve().parent / "fixtures" / "categories.json").read_text())
    for i, c in enumerate(rows):
        Category.objects.get_or_create(id=c["id"], defaults={"name": c["name"], "order": i})
        for j, s in enumerate(c["subs"]):
            Category.objects.get_or_create(id=s["id"], defaults={"name": s["name"], "order": j, "parent_id": c["id"]})
