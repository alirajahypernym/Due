from django.urls import path

from . import views

urlpatterns = [
    path("", views.NotificationsView.as_view()),
    path("/read", views.ReadView.as_view()),
    path("/unread", views.UnreadView.as_view()),
    path("/stream", views.stream),
]
