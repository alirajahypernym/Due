"""Data room writes. Each runs in one transaction that first locks the
project row (the tree lock), so names chosen are still free when written and
moves can't race into cycles."""

from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from apps.core.exceptions import DueError, Forbidden
from apps.projects.models import Project, Team

from . import names, storage
from .models import Activity, Assignment, Deletion, DocumentType, Item, ItemAccess, Upload
from .room import Room

MAX_UPLOAD_BYTES = 5 * 1024**3  # 5 GB per file
MAX_IMPORT_ENTRIES = 5000
MAX_DEPTH = 20


def lock_tree(project: Project):
    Project.objects.select_for_update().filter(pk=project.pk).first()


def not_found():
    return DueError("Not found.", code="not_found", status_code=404)


def shown_or_404(room: Room, item_id: str | None) -> Item | None:
    if item_id is None:
        return None
    it = room.get_shown(item_id)
    if it is None:
        raise not_found()
    return it


def folder_or_root(room: Room, parent_id: str | None) -> Item | None:
    parent = shown_or_404(room, parent_id)
    if parent is not None and parent.kind != Item.FOLDER:
        raise DueError("Items can only go inside folders.", code="invalid_parent", status_code=422)
    return parent


def record(room: Room, user, action: str, item: Item, count=1, duration=None):
    Activity.objects.create(
        project=room.project,
        action=action,
        item=item,
        item_kind=item.kind,
        item_name=item.name,
        folder_path=" / ".join(a.name for a in room.ancestors(item)),
        count=count,
        duration_seconds=duration,
        actor=user,
        actor_name=user.name,
        actor_email=user.email,
    )


def document_type(type_id: str | None) -> DocumentType | None:
    if not type_id:
        return None
    dt = DocumentType.objects.filter(pk=type_id, deleted_at__isnull=True).first()
    if not dt:
        raise DueError("That document type doesn't exist.", code="invalid_document_type", status_code=422)
    return dt


# -- create -----------------------------------------------------------------


def create_folder(room: Room, user, parent_id, name) -> Item:
    name = names.normalize(name)
    with transaction.atomic():
        lock_tree(room.project)
        parent = folder_or_root(room, parent_id)
        if not room.can_upload_into(parent.id if parent else None):
            raise Forbidden("You can't add folders here.")
        name = names.unique_name(name, room.taken_names(parent.id if parent else None), is_file=False)
        return Item.objects.create(project=room.project, parent=parent, kind=Item.FOLDER, name=name, created_by=user)


def create_placeholder(room: Room, user, parent_id, name, type_id=None) -> Item:
    name = names.normalize(name)
    with transaction.atomic():
        lock_tree(room.project)
        parent = folder_or_root(room, parent_id)
        dt = document_type(type_id)
        if not room.can_manage_at(parent.id if parent else None):
            raise Forbidden("Only people who manage this folder can add placeholders.")
        name = names.unique_name(name, room.taken_names(parent.id if parent else None), is_file=True)
        return Item.objects.create(
            project=room.project, parent=parent, kind=Item.FILE, name=name, created_by=user, document_type=dt
        )


def start_upload(room: Room, user, *, parent_id, placeholder_id, name, content_type, size) -> tuple[Upload, dict]:
    name = names.normalize(name)
    if size is None or size < 0:
        raise DueError("The file size is missing.", code="validation_error", status_code=422)
    if size > MAX_UPLOAD_BYTES:
        raise DueError("Files can be up to 5 GB.", code="file_too_large", status_code=422)
    content_type = (content_type or "application/octet-stream")[:255]
    placeholder = None
    parent = None
    if placeholder_id:
        placeholder = shown_or_404(room, placeholder_id)
        if placeholder.kind != Item.FILE:
            raise DueError("Only a file can be filled.", code="not_a_file", status_code=422)
        if not room.can[placeholder.id].upload:
            raise Forbidden("You can't upload here.")
        if not placeholder.is_placeholder:
            raise DueError("This file already has its document.", code="not_a_placeholder", status_code=409)
        parent_id = placeholder.parent_id
    else:
        parent = folder_or_root(room, parent_id)
        if not room.can_upload_into(parent.id if parent else None):
            raise Forbidden("You can't upload here.")
    up = Upload(
        project=room.project,
        user=user,
        parent=parent if not placeholder else (room.items.get(parent_id) if parent_id else None),
        placeholder=placeholder,
        name=name,
        content_type=content_type,
        size=size,
        expires_at=timezone.now() + timedelta(seconds=storage.UPLOAD_TTL),
    )
    up.object_key = storage.file_key(room.project.organization_id, room.project.id, str(up.id), name, content_type)
    up.save()
    return up, storage.presign_put(up.object_key, content_type, size)


def complete_upload(room_factory, user, upload: Upload) -> Item:
    """`room_factory` rebuilds the caller's room under the tree lock."""
    with transaction.atomic():
        upload = Upload.objects.select_for_update().get(pk=upload.pk)
        lock_tree(upload.project)
        room: Room = room_factory()
        if upload.completed_at and upload.item_id:
            return Item.objects.get(pk=upload.item_id)
        target_parent = upload.parent_id
        if upload.placeholder_id:
            ph = room.items.get(upload.placeholder_id)
            if ph is None:
                raise DueError("The placeholder was deleted.", code="upload_target_gone", status_code=409)
            if not room.can.get(ph.id) or not room.can[ph.id].upload:
                raise Forbidden("You can't upload here any more.")
            if not ph.is_placeholder:
                raise DueError("Someone already filled this placeholder.", code="not_a_placeholder", status_code=409)
        elif target_parent and target_parent not in room.items:
            raise DueError("The folder was deleted.", code="upload_target_gone", status_code=409)
        elif not room.can_upload_into(target_parent):
            raise Forbidden("You can't upload here any more.")
        if upload.expires_at < timezone.now():
            raise DueError("This upload expired. Start it again.", code="upload_expired", status_code=409)
        meta = storage.head(upload.object_key)
        if meta is None or int(meta.get("ContentLength", -1)) != upload.size:
            raise DueError("The file hasn't arrived yet.", code="upload_not_received", status_code=409)
        now = timezone.now()
        if upload.placeholder_id:
            item = Item.objects.select_for_update().get(pk=upload.placeholder_id)
        else:
            parent = room.items.get(target_parent) if target_parent else None
            item = Item(
                project=room.project,
                parent=parent,
                kind=Item.FILE,
                name=names.unique_name(upload.name, room.taken_names(target_parent), is_file=True),
                created_by=user,
            )
        item.object_key = upload.object_key
        item.size = upload.size
        item.content_type = upload.content_type
        item.uploaded_by = user
        item.uploaded_at = now
        item.updated_at = now
        item.save()
        upload.completed_at = now
        upload.item = item
        upload.save(update_fields=["completed_at", "item"])
        room.items[item.id] = item
        record(room, user, Activity.UPLOADED, item)
        project_id, user_id = room.project.id, user.id
        transaction.on_commit(lambda: _upload_alert(project_id, user_id))
        return item


def _upload_alert(project_id, user_id):
    from .tasks import schedule_upload_alert

    schedule_upload_alert(project_id, user_id)


def create_folder_tree(room: Room, user, parent_id, folders: list) -> list:
    """Directory upload, step one: create every folder at once, all or nothing.
    `folders` is [{"name", "folders": [...]}]; answers the same shape with ids."""
    count = _count_entries(folders, 1)
    if count > MAX_IMPORT_ENTRIES:
        raise DueError(f"At most {MAX_IMPORT_ENTRIES} folders at once.", code="validation_error", status_code=422)
    with transaction.atomic():
        lock_tree(room.project)
        parent = folder_or_root(room, parent_id)
        if not room.can_upload_into(parent.id if parent else None):
            raise Forbidden("You can't add folders here.")

        def make(nodes, parent_item, taken):
            out = []
            for n in nodes:
                nm = names.unique_name(names.normalize(n.get("name", "")), taken, is_file=False)
                taken.add(nm.lower())
                f = Item.objects.create(project=room.project, parent=parent_item, kind=Item.FOLDER, name=nm, created_by=user)
                out.append({"id": f.id, "name": nm, "folders": make(n.get("folders") or [], f, set())})
            return out

        return make(folders, parent, room.taken_names(parent.id if parent else None))


def _count_entries(nodes, depth):
    if depth > MAX_DEPTH:
        raise DueError(f"Folders can nest {MAX_DEPTH} levels deep at most.", code="validation_error", status_code=422)
    return sum(1 + _count_entries(n.get("folders") or n.get("entries") or [], depth + 1) for n in nodes)


# -- structure --------------------------------------------------------------


def _manageable(room: Room, item_id: str) -> Item:
    it = shown_or_404(room, item_id)
    if not room.can[it.id].manage:
        raise Forbidden("You can't change this item.")
    return it


def rename(room: Room, item_id: str, name: str) -> Item:
    name = names.normalize(name)
    with transaction.atomic():
        lock_tree(room.project)
        it = _manageable(room, item_id)
        if name == it.name:
            return it
        it.name = names.unique_name(name, room.taken_names(it.parent_id, exclude=it.id), is_file=it.kind == Item.FILE)
        it.updated_at = timezone.now()
        it.save(update_fields=["name", "updated_at"])
        return it


def move(room: Room, item_id: str, parent_id: str | None) -> Item:
    with transaction.atomic():
        lock_tree(room.project)
        it = _manageable(room, item_id)
        dest = folder_or_root(room, parent_id)
        if not room.can_manage_at(dest.id if dest else None):
            raise Forbidden("You can't move things into that folder.")
        if dest and (dest.id == it.id or dest.id in {d.id for d in room.descendants(it)}):
            raise DueError("A folder can't go inside itself.", code="invalid_parent", status_code=422)
        if it.parent_id == (dest.id if dest else None):
            return it
        it.parent = dest
        it.name = names.unique_name(it.name, room.taken_names(dest.id if dest else None), is_file=it.kind == Item.FILE)
        it.updated_at = timezone.now()
        it.save(update_fields=["parent", "name", "updated_at"])
        return it


def set_document_type(room: Room, item_id: str, type_id: str | None) -> Item:
    with transaction.atomic():
        it = shown_or_404(room, item_id)
        if it.kind != Item.FILE:
            raise DueError("Only files have a document type.", code="not_a_file", status_code=422)
        dt = document_type(type_id)
        if not room.can[it.id].manage:
            raise Forbidden("You can't change this file.")
        if it.document_type_id != (dt.id if dt else None):
            it.document_type = dt
            it.updated_at = timezone.now()
            it.save(update_fields=["document_type", "updated_at"])
        return it


def delete(room: Room, user, item_ids: list[str]) -> Deletion:
    if not 1 <= len(item_ids) <= 200 or len(set(item_ids)) != len(item_ids):
        raise DueError("Choose between 1 and 200 different items.", code="validation_error", status_code=422)
    with transaction.atomic():
        lock_tree(room.project)
        roots = [_manageable(room, i) for i in item_ids]
        # Drop roots that sit inside another listed root.
        root_ids = {r.id for r in roots}
        roots = [r for r in roots if not any(a.id in root_ids for a in room.ancestors(r))]
        now = timezone.now()
        deletion = Deletion.objects.create(project=room.project, deleted_by=user, root_ids=[r.id for r in roots])
        for r in roots:
            inside = room.descendants(r)
            Item.objects.filter(pk__in=[r.id] + [d.id for d in inside]).update(deleted_at=now, deletion=deletion)
            record(room, user, Activity.DELETED, r, count=1 + len(inside))
        return deletion


def restore(room_factory, user, deletion: Deletion) -> list[Item]:
    with transaction.atomic():
        lock_tree(deletion.project)
        if deletion.restored_at:
            raise DueError("This was already restored.", code="already_restored", status_code=409)
        room: Room = room_factory()
        restored = []
        for root in Item.objects.filter(pk__in=deletion.root_ids, deletion=deletion):
            parent_live = root.parent_id is None or root.parent_id in room.items
            if not parent_live:
                root.parent = None  # its folder is gone; it comes back at the top level
            if not room.can_manage_at(root.parent_id):
                raise Forbidden("You can't restore into that folder.")
            root.name = names.unique_name(root.name, room.taken_names(root.parent_id), is_file=root.kind == Item.FILE)
            root.save(update_fields=["parent", "name"])
            restored.append(root)
        n = Item.objects.filter(deletion=deletion).update(deleted_at=None, deletion=None)
        deletion.restored_at = timezone.now()
        deletion.restored_by = user
        deletion.save(update_fields=["restored_at", "restored_by"])
        fresh: Room = room_factory()
        for r in restored:
            record(fresh, user, Activity.RESTORED, r, count=max(1, n // max(1, len(restored))))
        return restored


# -- access & assignments -------------------------------------------------------

ANSWER_ORDER = ["view", "download", "upload", "manage"]


def normalize_actions(actions: list[str], is_file: bool) -> list[str]:
    acts = set(actions)
    unknown = acts - set(ANSWER_ORDER)
    if unknown:
        raise DueError("Unknown access action.", code="invalid_item_access", status_code=422)
    if "manage" in acts:
        acts |= {"view", "download", "upload"}
    if "download" in acts and "view" not in acts:
        raise DueError("Download needs view.", code="invalid_item_access", status_code=422)
    if is_file:
        if "upload" in actions and "manage" not in actions:
            raise DueError("Upload only applies to folders.", code="invalid_item_access", status_code=422)
        acts.discard("upload")
    return [a for a in ANSWER_ORDER if a in acts]


def access_of(room: Room, it: Item):
    own = {
        e.team_id: e.actions
        for e in ItemAccess.objects.filter(item=it, team__deleted_at__isnull=True).select_related("team")
    }
    inherited = []
    for anc in reversed(room.ancestors(it)):
        for e in ItemAccess.objects.filter(item=anc, team__deleted_at__isnull=True):
            inherited.append({"team_id": e.team_id, "actions": e.actions, "from_item_id": anc.id, "from_name": anc.name})
    return {"own": [{"team_id": t, "actions": a} for t, a in sorted(own.items())], "inherited": inherited}


def set_access(room: Room, user, item_id: str, entries: list[dict]):
    with transaction.atomic():
        lock_tree(room.project)
        it = _manageable(room, item_id)
        if len(entries) > 50 or len({e["team_id"] for e in entries}) != len(entries):
            raise DueError("Each team at most once, 50 at most.", code="validation_error", status_code=422)
        teams = {
            t.id: t for t in Team.objects.filter(project=room.project, deleted_at__isnull=True, is_managers=False)
        }
        clean = {}
        for e in entries:
            if e["team_id"] not in teams:
                raise DueError("That team isn't in this project.", code="invalid_team_access", status_code=422)
            clean[e["team_id"]] = normalize_actions(e.get("actions") or [], it.kind == Item.FILE)
        ItemAccess.objects.filter(item=it, team__deleted_at__isnull=True).exclude(team_id__in=list(clean)).delete()
        for team_id, acts in clean.items():
            if not acts:
                ItemAccess.objects.filter(item=it, team_id=team_id).delete()
                continue
            ItemAccess.objects.update_or_create(item=it, team_id=team_id, defaults={"actions": acts, "created_by": user})
        return it


def set_assignees(room: Room, user, item_id: str, user_ids: list[str]):
    from apps.projects.models import TeamMember

    with transaction.atomic():
        it = _manageable(room, item_id)
        on_project = set(
            TeamMember.objects.filter(team__project=room.project, team__deleted_at__isnull=True).values_list(
                "user_id", flat=True
            )
        )
        bad = [u for u in user_ids if u not in on_project]
        if bad:
            raise DueError("Reviewers must be on one of the project's teams.", code="invalid_assignee", status_code=422)
        # A folder hands its files (all the way down) to the same reviewers, as legacy
        # AssignDirToUsers did; only files the caller may manage are touched.
        files = [it] if it.kind == Item.FILE else [d for d in room.descendants(it) if d.kind == Item.FILE and room.can.get(d.id) and room.can[d.id].manage and not d.is_placeholder]
        for f in files:
            Assignment.objects.filter(item=f).exclude(user_id__in=user_ids).delete()
            for uid in user_ids:
                Assignment.objects.get_or_create(item=f, user_id=uid, defaults={"assigned_by": user})
        return it
