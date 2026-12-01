from django.urls import path

from . import views
from .models import QuestionnaireSet

Q = {"model": QuestionnaireSet}

urlpatterns = [
    path("/projects", views.AttachableProjectsView.as_view()),
    path("/owners", views.OwnersView.as_view()),
    path("/document-sets", views.SetsView.as_view()),
    path("/document-sets/<str:pk>", views.SetView.as_view()),
    path("/document-sets/<str:pk>/uploads", views.UploadsView.as_view()),
    path("/document-sets/<str:pk>/uploads/<uuid:fid>/complete", views.UploadCompleteView.as_view()),
    path("/document-sets/<str:pk>/files/<uuid:fid>", views.SetFileView.as_view()),
    path("/document-sets/<str:pk>/<str:action>", views.DocumentSetAttachView.as_view()),
    path("/questionnaire-sets", views.SetsView.as_view(**Q)),
    path("/questionnaire-sets/parse", views.ParseView.as_view(**Q)),
    path("/questionnaire-sets/template", views.QuestionnaireTemplateView.as_view(**Q)),
    path("/questionnaire-sets/<str:pk>", views.SetView.as_view(**Q)),
    path("/questionnaire-sets/<str:pk>/attach", views.QuestionnaireAttachView.as_view()),
]
