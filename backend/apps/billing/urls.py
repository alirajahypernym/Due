from django.urls import path

from . import views

urlpatterns = [
    path("", views.BillingView.as_view()),
    path("/checkout", views.CheckoutView.as_view()),
    path("/portal", views.PortalView.as_view()),
    path("/seats", views.SeatsView.as_view()),
    path("/webhook", views.webhook),
]
