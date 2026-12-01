from django.urls import path

from . import guided, views

urlpatterns = [
    path("", views.ProjectsView.as_view()),
    path("/recent", views.RecentProjectsView.as_view()),
    path("/guided", guided.GuidedProjectView.as_view()),
    path("/guided/options", guided.GuidedOptionsView.as_view()),
    path("/<str:key>", views.ProjectView.as_view()),
    path("/<str:key>/teams", views.TeamsView.as_view()),
    path("/<str:key>/teams/<str:team_id>", views.TeamView.as_view()),
    path("/<str:key>/teams/<str:team_id>/members", views.TeamMembersView.as_view()),
    path("/<str:key>/teams/<str:team_id>/invitable", views.InvitablePeopleView.as_view()),
    path("/<str:key>/teams/<str:team_id>/members/<str:user_id>", views.TeamMemberView.as_view()),
    path("/<str:key>/cover", views.CoverView.as_view()),
    path("/<str:key>/<str:action>", views.ProjectActionView.as_view()),
]
