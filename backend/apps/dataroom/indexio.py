"""Data room index: import a spreadsheet as folders and placeholders, export
the tree as a spreadsheet."""

import re

from django.db import transaction

from apps.core.exceptions import DueError, Forbidden
from apps.core.sheets import write_xlsx

from . import names
from .models import Item, ItemAccess
from .room import Room
from .services import MAX_DEPTH, MAX_IMPORT_ENTRIES, document_type, folder_or_root, lock_tree

_INDEX = re.compile(r"^\s*(\d+(?:\.\d+)*)\.?\s*$")


def build_tree(rows: list[dict]) -> list[dict]:
    """Rows [{"index": "1.2", "name": "...", "folder": bool?, "document_type_id"?}]
    become a tree by their index numbers. A row with children is a folder;
    a leaf is a placeholder unless marked as a folder. Rows without a valid
    index, or whose parent index is missing, are reported."""
    nodes: dict[str, dict] = {}
    top: list[dict] = []
    problems = []
    for n, row in enumerate(rows, start=1):
        name = (row.get("name") or "").strip()
        idx = (row.get("index") or "").strip()
        if not name:
            problems.append(f"Row {n}: no name.")
            continue
        m = _INDEX.match(idx) if idx else None
        node = {
            "name": name,
            "imported_index": idx[:255],
            "folder": bool(row.get("folder")),
            "document_type_id": row.get("document_type_id") or None,
            "entries": [],
        }
        if not m:
            top.append(node)
            continue
        key = m.group(1)
        if key in nodes:
            problems.append(f"Row {n}: index {key} is used twice.")
            continue
        nodes[key] = node
        parent_key = key.rsplit(".", 1)[0] if "." in key else None
        if parent_key is None:
            top.append(node)
        elif parent_key in nodes:
            nodes[parent_key]["entries"].append(node)
        else:
            problems.append(f"Row {n}: {key} comes before its parent {parent_key}.")
    if problems:
        raise DueError(problems[0] + (f" ({len(problems) - 1} more)" if len(problems) > 1 else ""), code="invalid_index", status_code=422)
    return top


def import_tree(room: Room, user, parent_id, entries: list[dict]) -> int:
    total = _count(entries, 1)
    if not 1 <= total <= MAX_IMPORT_ENTRIES:
        raise DueError(f"Import between 1 and {MAX_IMPORT_ENTRIES} entries.", code="validation_error", status_code=422)
    with transaction.atomic():
        lock_tree(room.project)
        parent = folder_or_root(room, parent_id)
        if not room.can_manage_at(parent.id if parent else None):
            raise Forbidden("Only people who manage this folder can import an index.")
        created = 0

        def make(nodes, parent_item, taken):
            nonlocal created
            for n in nodes:
                is_folder = bool(n.get("entries")) or n.get("folder")
                nm = names.unique_name(names.normalize(n["name"]), taken, is_file=not is_folder)
                taken.add(nm.lower())
                it = Item.objects.create(
                    project=room.project,
                    parent=parent_item,
                    kind=Item.FOLDER if is_folder else Item.FILE,
                    name=nm,
                    imported_index=(n.get("imported_index") or "")[:255],
                    document_type=None if is_folder else document_type(n.get("document_type_id")),
                    created_by=user,
                )
                created += 1
                if is_folder:
                    make(n.get("entries") or [], it, set())

        make(entries, parent, room.taken_names(parent.id if parent else None))
        return created


def _count(nodes, depth):
    if depth > MAX_DEPTH:
        raise DueError(f"The index nests deeper than {MAX_DEPTH} levels.", code="validation_error", status_code=422)
    return sum(1 + _count(n.get("entries") or [], depth + 1) for n in nodes)


def export_index(room: Room) -> bytes:
    if not (room.sees_everything and room.access.can("downloadAllItems")):
        raise Forbidden("Only managers and people who can download everything can export the index.")
    teams_by_item: dict[str, set[str]] = {}
    for e in ItemAccess.objects.filter(item__project=room.project, team__deleted_at__isnull=True).select_related("team"):
        if "view" in e.actions:
            teams_by_item.setdefault(e.item_id, set()).add(e.team.name)
    rows = []
    for it in room.hydrate(sorted(room.items.values(), key=lambda i: [int(p) for p in room.index_of(i.id).split(".") if p])):
        if it.id not in room.full:
            continue
        inherited = set()
        for a in room.ancestors(it) + [it]:
            inherited |= teams_by_item.get(a.id, set())
        rows.append(
            [
                room.index_of(it.id),
                it.name,
                "Folder" if it.is_folder else ("Placeholder" if it.is_placeholder else "File"),
                " / ".join(a.name for a in room.ancestors(it)),
                it.document_type.display_name if it.document_type_id else "",
                it.size or "",
                it.uploaded_by.name if it.uploaded_by_id else "",
                it.uploaded_at.strftime("%Y-%m-%d %H:%M") if it.uploaded_at else "",
                ", ".join(["Managers", *sorted(inherited)]),
                it.imported_index,
            ]
        )
    return write_xlsx(
        "Index",
        ["Index", "Name", "Kind", "Folder", "Document type", "Size (bytes)", "Uploaded by", "Uploaded", "Teams", "Imported index"],
        rows,
    )
