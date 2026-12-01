"""manage.py demo_logins: renames an existing demo to role-based logins in place."""

import pytest
from django.core.management import call_command

from apps.accounts.models import User
from apps.core import demo


@pytest.fixture
def old_demo(db, settings, monkeypatch):
    monkeypatch.setenv("SEED_DEMO", "true")
    monkeypatch.setenv("DEV_SEED_PASSWORD", "Shared-demo-pass-2026")
    people = {}
    for key, (_, _, old) in demo.ACCOUNTS.items():
        people[key] = User.objects.create_user(email=old[0], password="old-password-123", name=f"Old {key}")
    return people


def test_renames_every_account_and_sets_the_shared_password(old_demo):
    from apps.dataroom.models import Activity

    from apps.projects.models import Project  # noqa: F401  (models loaded)

    call_command("demo_logins")
    for key, (email, name, old) in demo.ACCOUNTS.items():
        u = User.objects.get(pk=old_demo[key].pk)
        assert (u.email, u.name) == (email, name)
        assert u.check_password("Shared-demo-pass-2026") and not u.check_password("old-password-123")
        assert not User.objects.filter(email=old[0]).exists()
    assert Activity.objects.exclude(actor_email__endswith=demo.DOMAIN).filter(actor__isnull=False).count() == 0


def test_running_again_changes_nothing(old_demo):
    call_command("demo_logins")
    stamps = {u.pk: (u.email, u.password) for u in User.objects.all()}
    call_command("demo_logins")
    assert {u.pk: (u.email, u.password) for u in User.objects.all()} == stamps


def test_refuses_outside_a_demo(db, settings, monkeypatch):
    from django.core.management.base import CommandError

    settings.DEBUG = False
    monkeypatch.delenv("SEED_DEMO", raising=False)
    with pytest.raises(CommandError):
        call_command("demo_logins")
