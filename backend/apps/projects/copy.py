"""Copy a project into another organization (legacy Projects.MigrateProject, an
operator tool with no screen), run as `manage.py copy_project`.

Copied: the project and its managers team (the person running it becomes the copy's
manager), the data room (folders and files, each file's bytes copied under the new
organization), the review templates in scope, answers, requests and their answers.
Not copied: people and teams of the source organization, activity, tasks and risks
(legacy didn't copy them either). The source project is left as it was."""

from __future__ import annotations

from django.db import transaction

from apps.core.ids import new_id
from apps.core.text import unique_slug


def copy_project(project, organization, actor):
    from apps.dataroom import storage
    from apps.dataroom.models import Item
    from apps.review.models import FormValue, ProjectTemplate
    from apps.rfi.models import Counter, Response, Rfi

    from .models import ALL_FLAGS, Project, Team, TeamMember

    copies: list[tuple[str, str]] = []  # (source key, new key), copied after commit
    with transaction.atomic():
        new = Project.objects.get(pk=project.pk)
        new.pk = None
        new.id = new_id()
        new.organization = organization
        new.slug = unique_slug(project.name)
        new.creator = actor
        new.cover_image_key = ""
        new.save()
        managers = Team.objects.create(project=new, name=Team.MANAGERS_NAME, is_managers=True, flags=ALL_FLAGS)
        TeamMember.objects.create(team=managers, user=actor)

        ids: dict[str, str] = {}
        items = list(Item.objects.filter(project=project, deleted_at__isnull=True).order_by("created_at"))
        for it in items:
            ids[it.id] = new_id()
        for it in sorted(items, key=lambda i: (i.parent_id is not None, i.created_at)):
            old_key = it.object_key
            it.pk = ids[it.id]
            it.project = new
            it.parent_id = ids.get(it.parent_id) if it.parent_id else None
            it.deletion = None
            if old_key:
                it.object_key = f"{organization.id}/dataroom/{new.id}/{new_id()}{'.' + old_key.rsplit('.', 1)[-1] if '.' in old_key.rsplit('/', 1)[-1] else ''}"
                copies.append((old_key, it.object_key))
            it.save(force_insert=True)

        ProjectTemplate.objects.bulk_create([ProjectTemplate(project=new, template_id=t) for t in ProjectTemplate.objects.filter(project=project).values_list("template_id", flat=True)])
        FormValue.objects.bulk_create([
            FormValue(project=new, item_id=ids.get(fv.item_id) if fv.item_id else None, row=fv.row, question_id=fv.question_id, value=fv.value, user=fv.user)
            for fv in FormValue.objects.filter(project=project) if not fv.item_id or fv.item_id in ids
        ])
        for r in Rfi.objects.filter(project=project, deleted_at__isnull=True).prefetch_related("documents", "categories"):
            docs = [ids[d.id] for d in r.documents.all() if d.id in ids]
            cats = list(r.categories.all())
            answers = list(Response.objects.filter(rfi=r, deleted_at__isnull=True).prefetch_related("documents"))
            accepted = r.accepted_answer_id
            r.pk = new_id()
            r.project, r.vendor, r.accepted_answer = new, None, None
            r.save(force_insert=True)
            r.documents.set(docs)
            r.categories.set(cats)
            for a in answers:
                a_docs = [ids[d.id] for d in a.documents.all() if d.id in ids]
                was = a.id
                a.pk = new_id()
                a.rfi = r
                a.save(force_insert=True)
                a.documents.set(a_docs)
                if was == accepted:
                    Rfi.objects.filter(pk=r.pk).update(accepted_answer=a)
        last = Counter.objects.filter(project=project).values_list("last", flat=True).first()
        if last:
            Counter.objects.create(project=new, last=last)

        def copy_bytes():
            for src, dst in copies:
                try:
                    storage.copy(src, dst)
                except Exception:  # noqa: BLE001  - a missing source leaves that file empty, as legacy did
                    pass

        transaction.on_commit(copy_bytes)
    return new
