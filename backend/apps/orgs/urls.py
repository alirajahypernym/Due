from django.urls import path

from . import views

urlpatterns = [
    path("", views.OrganizationsView.as_view()),
    path("/active", views.ActiveOrganizationView.as_view()),
    path("/active/logo", views.LogoView.as_view()),
    path("/members", views.MembersView.as_view()),
    path("/members/<str:user_id>", views.MemberView.as_view()),
    path("/invitations", views.InvitationsView.as_view()),
    path("/invitations/received", views.ReceivedInvitationsView.as_view()),
    path("/invitations/received/<str:pk>", views.ReceivedInvitationView.as_view()),
    path("/invitations/received/<str:pk>/<str:action>", views.ReceivedInvitationView.as_view()),
    path("/invitations/<str:pk>/<str:action>", views.InvitationActionView.as_view()),
]
