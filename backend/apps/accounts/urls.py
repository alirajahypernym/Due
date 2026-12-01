from django.urls import path

from . import google, security, views

urlpatterns = [
    path("/csrf", views.CsrfView.as_view()),
    path("/sign-up", views.SignUpView.as_view()),
    path("/sign-in", views.SignInView.as_view()),
    path("/google", google.GoogleSignInView.as_view()),
    path("/google/config", google.GoogleConfigView.as_view()),
    path("/sign-out", views.SignOutView.as_view()),
    path("/verify-email", views.VerifyEmailView.as_view()),
    path("/verify-email/resend", views.ResendVerificationView.as_view()),
    path("/password/forgot", views.ForgotPasswordView.as_view()),
    path("/password/reset", views.ResetPasswordView.as_view()),
    path("/me", views.MeView.as_view()),
    path("/me/password", views.ChangePasswordView.as_view()),
    path("/me/notifications", views.NotificationSettingsView.as_view()),
    path("/sign-in/mfa", security.MfaSignInView.as_view()),
    path("/sign-in/passkey/options", security.PasskeyOptionsView.as_view()),
    path("/sign-in/passkey", security.PasskeySignInView.as_view()),
    path("/reauth", security.ReauthView.as_view()),
    path("/me/security", security.SecurityView.as_view()),
    path("/me/totp", security.TotpView.as_view()),
    path("/me/totp/confirm", security.TotpConfirmView.as_view()),
    path("/me/recovery-codes", security.RecoveryCodesView.as_view()),
    path("/me/passkeys/options", security.PasskeyRegisterOptionsView.as_view()),
    path("/me/passkeys", security.PasskeysView.as_view()),
    path("/me/passkeys/<str:pk>", security.PasskeyView.as_view()),
    path("/me/sessions/others", security.OtherSessionsView.as_view()),
    path("/me/sessions/<str:pk>", security.SessionView.as_view()),
]
