import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.orgs.services import create_organization


@pytest.fixture(autouse=True)
def _isolate(settings):
    settings.CELERY_TASK_ALWAYS_EAGER = True
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    cache.clear()


def make_user(email="owner@example.com", name="Ola Owner", password="correct horse battery"):
    return User.objects.create_user(email=email, name=name, password=password, email_verified_at=timezone.now())


@pytest.fixture
def owner(db):
    return make_user()


@pytest.fixture
def org(owner):
    return create_organization(user=owner, name="Metis")


def client_for(user):
    c = APIClient()
    c.force_authenticate(user)
    c.force_login(user)
    return c


@pytest.fixture
def owner_client(owner, org):
    return client_for(owner)
