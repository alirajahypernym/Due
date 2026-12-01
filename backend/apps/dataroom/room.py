"""What one person may see and do in a project's data room.

The rules (ported from the v3 design, see docs/02-legacy-code-analysis.md):

- Entry actions on an item: the union of the caller's teams' ItemAccess on
  the item and every folder above it. For an external caller (CLIENT,
  VENDOR) a `manage` entry counts as `view` only.
- Hidden (externals are kept apart): for an external caller, anything whose
  creator is another external who shares no team of the project with them,
  and everything inside such a folder.
- Seen in full: not hidden, and a manager, `viewAllItems`, a view or manage
  entry, an assignment, or the caller created it.
- Navigation only: a folder not seen in full that the caller may upload into,
  or that lies above something seen in full or uploadable. It shows its name
  and count only.
- Download: an uploaded file seen in full, for managers, `downloadAllItems`,
  a download entry (manage, internal only), or its creator.
- Upload: into a folder shown (or a placeholder's folder) for managers,
  `uploadAllItems`, an upload entry (manage, internal only). At the root:
  managers and `uploadAllItems` only.
- Manage (rename, move, delete, access, type): seen in full, and a manager,
  `manageAllItems` or a manage entry; never an external caller.
- Index: the 1-based position among live siblings (folders first, then
  natural name order, then id), joined up the chain ("3.1.4"). The same for
  everyone, so it has gaps under partial access.

Everything is computed from one read of the project's live items.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass

from apps.orgs.models import Membership, Role
from apps.projects.access import ProjectAccess
from apps.projects.models import Flag, Team, TeamMember

from .models import Assignment, Item, ItemAccess
from .names import natural_key

EXTERNAL_ROLES = (Role.CLIENT, Role.VENDOR)

# Everything the access rules and listings need, without the date columns: turning
# 10,000 rows into full model objects (and parsing their dates) was most of the time a
# large room took per request. Dates are filled in for the items shown (`Room.hydrate`).
LEAN_FIELDS = (
    "id", "project_id", "parent_id", "kind", "name", "imported_index", "created_by_id", "deletion_id",
    "document_type_id", "object_key", "size", "content_type", "uploaded_by_id", "review_status", "reviewed_by_id",
)
DATE_FIELDS = ("created_at", "updated_at", "uploaded_at", "announced_at", "reviewed_at")


def _load_items(project) -> dict[str, Item]:
    from django.db.models.base import ModelState

    out: dict[str, Item] = {}
    for row in Item.objects.filter(project=project, deleted_at__isnull=True).values_list(*LEAN_FIELDS):
        it = Item.__new__(Item)
        it.__dict__.update(zip(LEAN_FIELDS, row))
        it.__dict__["deleted_at"] = None
        state = ModelState()
        state.adding, state.db = False, "default"
        it._state = state
        out[it.id] = it
    return out


@dataclass
class Can:
    view: bool = False
    download: bool = False
    upload: bool = False
    manage: bool = False


class Room:
    def __init__(self, access: ProjectAccess, membership: Membership):
        self.access = access
        self.project = access.project
        self.user_id = membership.user_id
        self.external = membership.role in EXTERNAL_ROLES and not access.is_manager
        self.items: dict[str, Item] = _load_items(self.project)
        self.children: dict[str | None, list[Item]] = defaultdict(list)
        for it in self.items.values():
            self.children[it.parent_id].append(it)
        for kids in self.children.values():
            kids.sort(key=lambda i: (i.kind != Item.FOLDER, natural_key(i.name), i.id))

        live_teams = Team.objects.filter(project=self.project, deleted_at__isnull=True)
        self.entries: dict[str, set[str]] = defaultdict(set)
        for e in ItemAccess.objects.filter(item__project=self.project, team__in=live_teams, team_id__in=access.team_ids):
            acts = set(e.actions)
            if self.external and ItemAccess.MANAGE in acts:
                acts = {ItemAccess.VIEW}
            self.entries[e.item_id] |= acts
        self.assigned = set(
            Assignment.objects.filter(item__project=self.project, user_id=self.user_id).values_list("item_id", flat=True)
        )

        self._hidden_creators: set[str] = set()
        if self.external:
            org_id = self.project.organization_id
            internal = set(
                Membership.objects.filter(organization_id=org_id)
                .exclude(role__in=EXTERNAL_ROLES)
                .values_list("user_id", flat=True)
            )
            teammates = set(
                TeamMember.objects.filter(team_id__in=access.team_ids, team__deleted_at__isnull=True).values_list(
                    "user_id", flat=True
                )
            )
            creators = {i.created_by_id for i in self.items.values()}
            self._hidden_creators = {c for c in creators if c not in internal and c != self.user_id and c not in teammates}

        self._index: dict[str, str] = {}
        self._compute()

    def _attach_related(self, items):
        """Joining people and document types onto every row made a large room slow: 10,000
        files built 30,000 objects. A room has few distinct people and types, so read those
        once, for the items being shown, and hand the same objects to each."""
        from apps.accounts.models import User

        from .models import DocumentType

        items = [i for i in items if "created_by" not in i._state.fields_cache]
        if not items:
            return
        people_ids, type_ids = set(), set()
        for it in items:
            people_ids.add(it.created_by_id)
            if it.uploaded_by_id:
                people_ids.add(it.uploaded_by_id)
            if it.document_type_id:
                type_ids.add(it.document_type_id)
        people = User.objects.in_bulk(people_ids)
        types = DocumentType.objects.in_bulk(type_ids)
        for it in items:
            cache = it._state.fields_cache
            cache["created_by"] = people.get(it.created_by_id)
            cache["uploaded_by"] = people.get(it.uploaded_by_id) if it.uploaded_by_id else None
            cache["document_type"] = types.get(it.document_type_id) if it.document_type_id else None

    def hydrate(self, items):
        """Fill in what `_load_items` leaves out (dates, the people and document type), for
        the items about to be shown, in a few queries. Reading one without this still works:
        Django loads it, one item at a time."""
        self._attach_related(items)
        need = [i.id for i in items if "updated_at" not in i.__dict__]
        if not need:
            return items
        for row in Item.objects.filter(id__in=need).values_list("id", *DATE_FIELDS):
            it = self.items.get(row[0])
            if it is not None:
                it.__dict__.update(zip(DATE_FIELDS, row[1:]))
        return items

    # -- computation ----------------------------------------------------

    def _flag(self, flag: str) -> bool:
        return self.access.can(flag)

    def _compute(self):
        self.full: set[str] = set()
        self.hidden: set[str] = set()
        self.can: dict[str, Can] = {}
        self.chain_acts: dict[str, set[str]] = {}

        def walk(parent_id, inherited: set[str], hidden: bool, prefix: str):
            for pos, it in enumerate(self.children.get(parent_id, []), start=1):
                self._index[it.id] = f"{prefix}{pos}"
                acts = inherited | self.entries.get(it.id, set())
                hid = hidden or (self.external and it.created_by_id in self._hidden_creators)
                self.chain_acts[it.id] = acts
                if hid:
                    self.hidden.add(it.id)
                c = Can()
                if not hid:
                    full = (
                        self.access.is_manager
                        or self._flag(Flag.VIEW_ALL_ITEMS)
                        or ItemAccess.VIEW in acts
                        or ItemAccess.MANAGE in acts
                        or it.id in self.assigned
                        or it.created_by_id == self.user_id
                    )
                    manage_entry = ItemAccess.MANAGE in acts and not self.external
                    if full:
                        self.full.add(it.id)
                        c.view = True
                        c.manage = not self.external and (
                            self.access.is_manager or self._flag(Flag.MANAGE_ALL_ITEMS) or manage_entry
                        )
                        if it.kind == Item.FILE and it.object_key:
                            c.download = (
                                self.access.is_manager
                                or self._flag(Flag.DOWNLOAD_ALL_ITEMS)
                                or ItemAccess.DOWNLOAD in acts
                                or manage_entry
                                or it.created_by_id == self.user_id
                            )
                    if it.kind == Item.FOLDER:
                        c.upload = (
                            self.access.is_manager
                            or self._flag(Flag.UPLOAD_ALL_ITEMS)
                            or ItemAccess.UPLOAD in acts
                            or manage_entry
                        )
                self.can[it.id] = c
                if it.kind == Item.FOLDER:
                    walk(it.id, acts, hid, f"{prefix}{pos}.")

        walk(None, set(), False, "")
        # A placeholder may be filled by whoever may upload into its folder.
        for it in self.items.values():
            if it.is_placeholder and it.id in self.can and it.id not in self.hidden:
                self.can[it.id].upload = self.can_upload_into(it.parent_id)

        # Navigation: folders above anything seen in full or uploadable.
        anchors = set(self.full) | {i for i, c in self.can.items() if c.upload}
        self.nav: set[str] = set()
        for a in anchors:
            p = self.items[a].parent_id
            while p and p not in self.nav:
                if p not in self.full:
                    self.nav.add(p)
                p = self.items[p].parent_id
        for i, c in self.can.items():
            if c.upload and i not in self.full and self.items[i].kind == Item.FOLDER and i not in self.hidden:
                self.nav.add(i)
        self.nav -= self.hidden

    # -- queries --------------------------------------------------------

    def can_upload_into(self, folder_id: str | None) -> bool:
        if folder_id is None:
            return self.access.is_manager or self._flag(Flag.UPLOAD_ALL_ITEMS)
        return folder_id in self.can and self.can[folder_id].upload and self.is_shown(folder_id)

    def can_manage_at(self, folder_id: str | None) -> bool:
        if folder_id is None:
            return not self.external and (self.access.is_manager or self._flag(Flag.MANAGE_ALL_ITEMS))
        return self.can.get(folder_id, Can()).manage

    @property
    def manages_everything(self) -> bool:
        return self.can_manage_at(None)

    @property
    def sees_everything(self) -> bool:
        return self.access.is_manager or self._flag(Flag.VIEW_ALL_ITEMS)

    def is_shown(self, item_id: str) -> bool:
        return item_id in self.full or item_id in self.nav

    def index_of(self, item_id: str) -> str:
        return self._index.get(item_id, "")

    def get_shown(self, item_id: str | None) -> Item | None:
        if item_id is None:
            return None
        if not self.is_shown(item_id):
            return None
        return self.items[item_id]

    def shown_children(self, parent_id: str | None) -> list[Item]:
        return [i for i in self.children.get(parent_id, []) if self.is_shown(i.id)]

    def item_count(self, item: Item) -> int | None:
        return len(self.shown_children(item.id)) if item.kind == Item.FOLDER else None

    def ancestors(self, item: Item | None) -> list[Item]:
        out = []
        p = item.parent_id if item else None
        while p:
            out.append(self.items[p])
            p = self.items[p].parent_id
        return list(reversed(out))

    def path_names(self, item: Item) -> list[str]:
        return [a.name for a in self.ancestors(item)] + [item.name]

    def descendants(self, item: Item) -> list[Item]:
        out, stack = [], [item.id]
        while stack:
            for k in self.children.get(stack.pop(), []):
                out.append(k)
                if k.kind == Item.FOLDER:
                    stack.append(k.id)
        return out

    def taken_names(self, parent_id: str | None, exclude: str | None = None) -> set[str]:
        """Lower-cased live names in a folder, whoever may see them."""
        return {i.name.lower() for i in self.children.get(parent_id, []) if i.id != exclude}
