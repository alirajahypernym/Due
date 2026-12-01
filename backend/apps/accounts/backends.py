from django.contrib.auth.backends import ModelBackend

from .models import User


class EmailBackend(ModelBackend):
    """Email + password, case-insensitive on the email. Runs the hasher even
    for unknown emails so response time doesn't reveal which accounts exist."""

    def authenticate(self, request, email=None, password=None, username=None, **kwargs):
        email = email or username  # the Django admin's login form sends "username"
        if not email or not password:
            return None
        try:
            user = User.objects.get(email__iexact=email.strip())
        except User.DoesNotExist:
            User().set_password(password)
            return None
        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None
