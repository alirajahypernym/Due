from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.core.views import healthz
from apps.projects.dashboard import DashboardView
from apps.reports import urls as report_urls
from apps.review import urls as review_urls
from apps.rfi import urls as rfi_urls
from apps.tasks import urls as task_urls
from apps.tasks.views import OverviewView as TasksOverviewView

api_v1 = [
    path("auth", include("apps.accounts.urls")),
    path("dashboard", DashboardView.as_view()),
    path("orgs", include("apps.orgs.urls")),
    path("projects/<str:key>/dataroom", include("apps.dataroom.urls")),
    path("projects/<str:key>/reports", include(report_urls.project_urlpatterns)),
    path("projects/<str:key>/tasks", include(task_urls.project_urlpatterns)),
    path("tasks", TasksOverviewView.as_view()),
    path("notifications", include("apps.notifications.urls")),
    path("knowledge", include("apps.knowledge.urls")),
    path("billing", include("apps.billing.urls")),
    path("projects/<str:key>", include(review_urls.project_urlpatterns)),
    path("projects/<str:key>", include(rfi_urls.project_urlpatterns)),
    path("vendors", include(rfi_urls.vendor_urlpatterns)),
    path("library", include(report_urls.library_urlpatterns)),
    path("library", include(review_urls.library_urlpatterns)),
    path("projects", include("apps.projects.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("healthz", healthz),
    path("api/v1/", include(api_v1)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
