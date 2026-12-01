"""Answers the load balancer's health check before Django validates the Host
header (the balancer calls each task by its private IP)."""

from .views import healthz


class HealthCheckMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path == "/healthz":
            return healthz(request)  # includes the database check
        return self.get_response(request)
