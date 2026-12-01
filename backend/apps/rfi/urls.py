from django.urls import path

from . import questionnaires, suppliers, views

project_urlpatterns = [
    path("/rfis", views.RfisView.as_view()),
    path("/rfis/bulk", views.BulkView.as_view()),
    path("/rfis/categories", views.CategoriesView.as_view()),
    path("/rfis/people", views.PeopleView.as_view()),
    path("/rfis/export", views.ExportView.as_view()),
    path("/rfis/imports/parse", views.ImportParseView.as_view()),
    path("/rfis/imports", views.ImportView.as_view()),
    path("/rfis/from-template", views.FromTemplateView.as_view()),
    path("/rfis/analysis", views.AnalysisView.as_view()),
    path("/rfis/dashboard", views.DashboardView.as_view()),
    path("/rfis/questionnaires", questionnaires.QuestionnairesView.as_view()),
    path("/rfis/questionnaires/submit", questionnaires.SubmitView.as_view()),
    path("/rfis/<int:number>", views.RfiDetailView.as_view()),
    path("/rfis/<int:number>/responses/<str:response_id>", views.ResponseView.as_view()),
    path("/rfis/<int:number>/<str:action>", views.RfiActionView.as_view()),
]

vendor_urlpatterns = [
    path("", views.VendorsView.as_view()),
    path("/export", views.VendorExportView.as_view()),
    path("/parse", views.VendorParseView.as_view()),
    path("/<str:pk>", views.VendorView.as_view()),
    path("/<str:pk>/suppliers", suppliers.SuppliersView.as_view()),
    path("/<str:pk>/suppliers/send", suppliers.SendView.as_view()),
    path("/<str:pk>/suppliers/<str:sid>", suppliers.SupplierView.as_view()),
]
