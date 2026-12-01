from django.contrib.admin.apps import AdminConfig


class DueAdminConfig(AdminConfig):
    """The admin with Due's locked-down site (see adminsite.py)."""

    default_site = "apps.audit.adminsite.DueAdminSite"
