from django.urls import path

from . import views

urlpatterns = [
    path("/items", views.ItemsView.as_view()),
    path("/items/delete", views.BulkDeleteView.as_view()),
    path("/items/<str:item_id>", views.ItemView.as_view()),
    path("/items/<str:item_id>/preview", views.PreviewView.as_view()),
    path("/items/<str:item_id>/view-duration", views.ViewDurationView.as_view()),
    path("/items/<str:item_id>/view-link", views.LinkView.as_view(), {"which": "view-link"}),
    path("/items/<str:item_id>/download-link", views.LinkView.as_view(), {"which": "download-link"}),
    path("/items/<str:item_id>/<str:field>", views.ItemFieldView.as_view()),
    path("/folders", views.FoldersView.as_view()),
    path("/folder-trees", views.FolderTreesView.as_view()),
    path("/placeholders", views.PlaceholdersView.as_view()),
    path("/uploads", views.UploadsView.as_view()),
    path("/uploads/<uuid:upload_id>/complete", views.UploadCompleteView.as_view()),
    path("/deletions", views.DeletionsView.as_view()),
    path("/deletions/<str:deletion_id>/restore", views.RestoreView.as_view()),
    path("/document-types", views.DocumentTypesView.as_view()),
    path("/search", views.SearchView.as_view()),
    path("/people", views.PeopleView.as_view()),
    path("/activity", views.ActivityView.as_view()),
    path("/activity/export", views.ActivityExportView.as_view()),
    path("/index-export", views.IndexExportView.as_view()),
    path("/index-imports/parse", views.IndexParseView.as_view()),
    path("/index-imports", views.IndexImportView.as_view()),
    path("/downloads", views.DownloadsView.as_view()),
    path("/downloads/<str:job_id>", views.DownloadView.as_view()),
]
