"""How items look in API answers, judged for one caller."""

from apps.accounts.models import User

from .models import Item
from .room import Room


def person(u: User | None):
    if u is None:
        return None
    return {"id": u.id, "name": u.name, "email": u.email, "initials": u.initials}


def item_dict(room: Room, it: Item, assignees: dict[str, list] | None = None):
    full = it.id in room.full
    c = room.can.get(it.id)
    base = {
        "id": it.id,
        "kind": it.kind,
        "name": it.name,
        "parent_id": it.parent_id,
        "index": room.index_of(it.id),
        "view": "full" if full else "navigation",
        "item_count": room.item_count(it),
        "updated_at": it.updated_at,
        "can": {
            "view": bool(c and c.view),
            "download": bool(c and c.download),
            "upload": bool(c and c.upload),
            "manage": bool(c and c.manage),
        },
    }
    if not full:
        return base
    base.update(
        {
            "created_at": it.created_at,
            "created_by": person(it.created_by),
            "imported_index": it.imported_index if c and c.manage else None,
        }
    )
    if it.kind == Item.FILE:
        hide_uploader = room.external and it.uploaded_by_id in room._hidden_creators
        base.update(
            {
                "is_placeholder": it.is_placeholder,
                "size": it.size,
                "content_type": it.content_type,
                "document_type": (
                    {"id": it.document_type_id, "name": it.document_type.display_name} if it.document_type_id else None
                ),
                "uploaded_by": None if hide_uploader else person(it.uploaded_by),
                "uploaded_at": it.uploaded_at,
                "assignees": (assignees or {}).get(it.id, []),
            }
        )
    return base


def assignees_for(items: list[Item]) -> dict[str, list]:
    from .models import Assignment

    out: dict[str, list] = {}
    ids = [i.id for i in items if i.kind == Item.FILE]
    for a in Assignment.objects.filter(item_id__in=ids).select_related("user"):
        out.setdefault(a.item_id, []).append(person(a.user))
    return out


def items_payload(room: Room, items: list[Item]):
    room.hydrate(items)
    a = assignees_for(items)
    return [item_dict(room, i, a) for i in items]
