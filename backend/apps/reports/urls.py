from django.urls import path

from . import views

project_urlpatterns = [
    path("", views.TreeView.as_view()),
    path("/export", views.ExportView.as_view()),
    path("/details", views.DetailsView.as_view()),
    path("/templates", views.ReportTemplatesView.as_view()),
    path("/comments/<str:comment_id>", views.CommentView.as_view()),
    path("/<str:template_id>", views.SectionView.as_view()),
    path("/<str:template_id>/comments", views.CommentsView.as_view()),
]

library_urlpatterns = [
    path("/chapters", views.ChaptersView.as_view()),
    path("/document-types", views.DocumentTypesView.as_view()),
    path("/templates/<str:pk>", views.TemplateView.as_view()),
]
