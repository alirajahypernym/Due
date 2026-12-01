"""The Django admin, locked down: staff sign in with their password and an
authenticator code (a plain app session is not enough), and the admin is
reachable only from the allowed networks."""

import ipaddress

from django import forms
from django.conf import settings
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.signals import user_logged_in
from django.core.cache import cache
from django.dispatch import receiver
from django.http import Http404, HttpResponse

from .services import client_ip, record

ADMIN_MFA = "admin_mfa"

# Sign-in attempts allowed per window, counted per address and per account name, so
# neither one machine nor a spread of machines can keep guessing.
ADMIN_LOGIN_ATTEMPTS = 10
ADMIN_LOGIN_WINDOW = 15 * 60


def _over_limit(key: str) -> bool:
    cache.add(key, 0, ADMIN_LOGIN_WINDOW)
    try:
        n = cache.incr(key)
    except ValueError:  # expired between add and incr
        cache.set(key, 1, ADMIN_LOGIN_WINDOW)
        n = 1
    return n > ADMIN_LOGIN_ATTEMPTS


class AdminLoginForm(AdminAuthenticationForm):
    code = forms.CharField(label="Authenticator code", max_length=12, widget=forms.TextInput(attrs={"autocomplete": "one-time-code", "inputmode": "numeric"}))

    def confirm_login_allowed(self, user):
        from apps.accounts.mfa import verify_totp
        from apps.accounts.models import TotpDevice

        super().confirm_login_allowed(user)
        if not TotpDevice.objects.filter(user=user, confirmed_at__isnull=False).exists():
            record(self.request, "admin.sign_in_refused", actor=user, organization_id="", data={"reason": "no_totp"})
            raise forms.ValidationError("Set up an authenticator app in Due (Account → Security) before using the admin.", code="no_totp")
        if not verify_totp(user, self.cleaned_data.get("code") or ""):
            record(self.request, "admin.sign_in_refused", actor=user, organization_id="", data={"reason": "bad_code"})
            raise forms.ValidationError("That authenticator code isn't right.", code="bad_code")
        self.request._admin_mfa_ok = True


class DueAdminSite(admin.AdminSite):
    site_header = "Due administration"
    site_title = "Due admin"
    index_title = "Operations"
    login_form = AdminLoginForm

    def has_permission(self, request):
        return super().has_permission(request) and bool(request.session.get(ADMIN_MFA))

    def login(self, request, extra_context=None):
        if request.method == "POST":
            name = (request.POST.get("username") or "").strip().lower()
            by_ip = _over_limit(f"admin-login:ip:{client_ip(request)}")
            by_name = bool(name) and _over_limit(f"admin-login:user:{name}")
            if by_ip or by_name:
                record(request, "admin.sign_in_throttled", actor=None, organization_id="", data={"username": name[:254]})
                return HttpResponse("Too many sign-in attempts. Try again in 15 minutes.", status=429, content_type="text/plain")
        return super().login(request, extra_context)


@receiver(user_logged_in)
def _admin_login(sender, request, user, **kwargs):
    if request is not None and getattr(request, "_admin_mfa_ok", False):
        request.session[ADMIN_MFA] = True
        record(request, "admin.signed_in", actor=user, organization_id="")


class AdminNetworkMiddleware:
    """404 for /admin/ from outside ADMIN_ALLOWED_NETWORKS (when set)."""

    def __init__(self, get_response):
        self.get_response = get_response
        self.networks = [ipaddress.ip_network(n, strict=False) for n in getattr(settings, "ADMIN_ALLOWED_NETWORKS", [])]

    def __call__(self, request):
        if self.networks and request.path.startswith("/admin/"):
            ip = client_ip(request)
            try:
                addr = ipaddress.ip_address(ip) if ip else None
            except ValueError:
                addr = None
            if addr is None or not any(addr in n for n in self.networks):
                raise Http404
        return self.get_response(request)
