from django.urls import path

from . import views

project_urlpatterns = [
    path("", views.TasksView.as_view()),
    path("/people", views.PeopleView.as_view()),
    path("/<int:number>", views.TaskDetailView.as_view()),
    path("/<int:number>/comments", views.CommentsView.as_view()),
    path("/<int:number>/comments/<str:cid>", views.CommentView.as_view()),
    path("/<int:number>/<str:action>", views.TaskActionView.as_view()),
]
