from django.urls import path

from . import entities, library_edit as library, views

project_urlpatterns = [
    path("/entities", entities.EntitiesView.as_view()),
    path("/entities/<str:entity_id>", entities.EntityDetailView.as_view()),
    path("/reviews", views.ReviewQueueView.as_view()),
    path("/reviews/<str:item_id>", views.ReviewView.as_view()),
    path("/metrics", views.ProjectMetricsView.as_view()),
    path("/risks", views.RisksView.as_view()),
    path("/risks/export", views.RiskExportView.as_view()),
    path("/risks/suggestions/<str:action>", views.SuggestionView.as_view()),
    path("/risks/<str:risk_id>", views.RiskView.as_view()),
    path("/risks/<str:risk_id>/comments", views.RiskCommentsView.as_view()),
    path("/templates", views.ProjectTemplatesView.as_view()),
]

library_urlpatterns = [
    path("/questions", views.QuestionsView.as_view()),
    path("/questions/<str:pk>", views.QuestionView.as_view()),
    path("/questions/<str:pk>/duplicate", library.QuestionDuplicateView.as_view()),
    path("/templates", views.TemplatesView.as_view()),
    path("/key-issues", views.KeyIssuesView.as_view()),
    path("/key-issues/<str:pk>", library.KeyIssueView.as_view()),
    path("/key-issues/<str:pk>/duplicate", library.KeyIssueDuplicateView.as_view()),
]
