from rest_framework import authentication


class SessionAuthentication(authentication.SessionAuthentication):
    """Session auth that answers 401 (not 403) when there is no session, so
    the web app knows to sign out. CSRF is still enforced on unsafe methods."""

    def authenticate_header(self, request):
        return "Session"
