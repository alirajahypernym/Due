"""Django settings for the Due API.

Configuration is read from the environment (and a local `.env` file in
development). Production values come from AWS Secrets Manager via the task
environment, never from a baked-in file.
"""

from datetime import timedelta
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    CELERY_TASK_ALWAYS_EAGER=(bool, False),
    TRIAL_DAYS=(int, 30),
)
environ.Env.read_env(BASE_DIR / ".env")

DEBUG = env("DJANGO_DEBUG")
SECRET_KEY = env("DJANGO_SECRET_KEY")
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
# On Render, RENDER_EXTERNAL_URL is the service's own public address.
FRONTEND_URL = env("FRONTEND_URL", default=env("RENDER_EXTERNAL_URL", default="http://localhost:3010")).rstrip("/")

INSTALLED_APPS = [
    "apps.audit.admin_config.DueAdminConfig",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    "rest_framework",
    "drf_spectacular",
    "django_filters",
    "apps.core",
    "apps.accounts",
    "apps.orgs",
    "apps.projects",
    "apps.dataroom",
    "apps.review",
    "apps.rfi",
    "apps.reports",
    "apps.audit",
    "apps.notifications",
    "apps.tasks",
    "apps.knowledge",
    "apps.billing",
    "apps.legacy",
]

APPEND_SLASH = False

MIDDLEWARE = [
    "apps.core.health.HealthCheckMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.orgs.middleware.ActiveOrganizationMiddleware",
    "apps.accounts.middleware.SessionTrackingMiddleware",
    "apps.audit.adminsite.AdminNetworkMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# Production passes the RDS-managed secret's fields (DB_HOST, DB_USER,
# DB_PASSWORD…) instead of one URL, so the password rotates without a deploy.
if env("DATABASE_URL", default=""):
    DATABASES = {"default": env.db("DATABASE_URL")}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "HOST": env("DB_HOST"),
            "PORT": env.int("DB_PORT", default=5432),
            "NAME": env("DB_NAME", default="due"),
            "USER": env("DB_USER"),
            "PASSWORD": env("DB_PASSWORD"),
            "OPTIONS": {"sslmode": env("DB_SSLMODE", default="require")},
        }
    }
DATABASES["default"]["CONN_MAX_AGE"] = 60
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"
AUTHENTICATION_BACKENDS = ["apps.accounts.backends.EmailBackend"]
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "apps.legacy.hashers.LegacyBcryptHasher",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- Sessions & cookies -----------------------------------------------------
# The browser reaches the API through the web app's /api proxy, so the session
# cookie is first-party. It is HttpOnly; the CSRF cookie is readable by JS so
# the client can echo it in X-CSRFToken.
SESSION_COOKIE_NAME = "due_session"
SESSION_COOKIE_AGE = int(timedelta(days=14).total_seconds())
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEBUG
SESSION_ENGINE = "django.contrib.sessions.backends.cached_db"
CSRF_COOKIE_NAME = "due_csrf"
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = not DEBUG
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=[FRONTEND_URL])

# Passkeys belong to the web app's host (the API is reached through its proxy).
GOOGLE_CLIENT_ID = env("GOOGLE_CLIENT_ID", default="")  # Google Identity Services web client id; empty hides the button
WEBAUTHN_RP_ID = env("WEBAUTHN_RP_ID", default="") or None
# The Django admin answers only from these networks (CIDRs). Empty allows
# any address; production sets the office/VPN ranges.
ADMIN_ALLOWED_NETWORKS = env.list("ADMIN_ALLOWED_NETWORKS", default=[])
# Proxies in front of the API that append to X-Forwarded-For (the AWS load
# balancer: 1). 0 trusts no header and uses the socket address.
TRUSTED_PROXY_COUNT = env.int("TRUSTED_PROXY_COUNT", default=0)
if not DEBUG and not ADMIN_ALLOWED_NETWORKS:
    ADMIN_ALLOWED_NETWORKS = ["127.0.0.1/32"]

# --- Security headers -------------------------------------------------------
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
X_FRAME_OPTIONS = "DENY"
if not DEBUG:
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_HSTS_PRELOAD = True
    SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = True

# --- Cache (sessions, throttles) --------------------------------------------
REDIS_URL = env("REDIS_URL", default="redis://localhost:6379/0")
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
    }
}

# --- REST framework ---------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.core.auth.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "apps.core.pagination.PagePagination",
    "PAGE_SIZE": 50,
    "EXCEPTION_HANDLER": "apps.core.exceptions.exception_handler",
    "DEFAULT_THROTTLE_RATES": {
        "auth": "10/min",
        "auth_email": "5/hour",
        "user": "600/min",
    },
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.UserRateThrottle"],
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Due API",
    "DESCRIPTION": "Due diligence workspace API. Every route is scoped to the caller's active organization.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
}

# --- Email ------------------------------------------------------------------
# Production: "apps.core.ses.SESEmailBackend" (the task role sends; no SMTP password).
EMAIL_BACKEND = env("EMAIL_BACKEND", default="django.core.mail.backends.smtp.EmailBackend")
AWS_REGION = env("AWS_REGION", default="ap-southeast-2")
SES_CONFIGURATION_SET = env("SES_CONFIGURATION_SET", default="")
EMAIL_HOST = env("EMAIL_HOST", default="localhost")
EMAIL_PORT = env.int("EMAIL_PORT", default=1025)
# A hosted SMTP provider (Render has no mail service of its own) signs in over TLS.
EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=False)
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="Due <no-reply@due.localhost>")

# --- Object storage ---------------------------------------------------------
S3 = {
    "endpoint_url": env("S3_ENDPOINT_URL", default="") or None,  # empty means AWS S3
    "public_endpoint_url": env("S3_PUBLIC_ENDPOINT_URL", default="") or None,
    "bucket": env("S3_BUCKET", default="due-dataroom"),
    "access_key": env("S3_ACCESS_KEY", default=None),
    "secret_key": env("S3_SECRET_KEY", default=None),
    "region": env("S3_REGION", default="us-east-1"),
    "conditional_writes": env.bool("S3_CONDITIONAL_WRITES", default=True),  # false for Backblaze B2
}

# --- Celery -----------------------------------------------------------------
CELERY_BROKER_URL = REDIS_URL
CELERY_RESULT_BACKEND = None
CELERY_TASK_ALWAYS_EAGER = env("CELERY_TASK_ALWAYS_EAGER")
CELERY_TASK_ACKS_LATE = True

# --- Billing (Stripe) -------------------------------------------------------
# Prices are chosen on the server from these ids; the browser only names a
# plan and an interval. Amounts are for display and must match Stripe.
STRIPE_SECRET_KEY = env("STRIPE_SECRET_KEY", default="")
STRIPE_WEBHOOK_SECRET = env("STRIPE_WEBHOOK_SECRET", default="")
BILLING_PRICES = {
    "TEAMS": {
        "month": {"price": env("STRIPE_PRICE_TEAMS_MONTH", default=""), "amount": env.int("BILLING_TEAMS_MONTH_CENTS", default=4900)},
        "year": {"price": env("STRIPE_PRICE_TEAMS_YEAR", default=""), "amount": env.int("BILLING_TEAMS_YEAR_CENTS", default=49000)},
    },
}
BILLING_CURRENCY = env("BILLING_CURRENCY", default="usd")
ENFORCE_PAID_FEATURES = env.bool("ENFORCE_PAID_FEATURES", default=True)  # false on the free demo
SALES_EMAIL = env("SALES_EMAIL", default="sales@doitwithdue.com")

# --- Legacy migration ------------------------------------------------------
# The production v0.0.28 database and bucket, read once at cutover by
# `manage.py migrate_legacy` and `manage.py relocate_objects`. Unset otherwise.
LEGACY_DATABASE_URL = env("LEGACY_DATABASE_URL", default="")
LEGACY_S3 = {
    "bucket": env("LEGACY_S3_BUCKET", default=""),
    "endpoint_url": env("LEGACY_S3_ENDPOINT_URL", default=None),
    "access_key": env("LEGACY_S3_ACCESS_KEY", default=None),
    "secret_key": env("LEGACY_S3_SECRET_KEY", default=None),
    "region": env("LEGACY_S3_REGION", default="us-east-1"),
}

# --- Product ----------------------------------------------------------------
TRIAL_DAYS = env("TRIAL_DAYS")
INVITATION_TTL = timedelta(days=14)
EMAIL_VERIFICATION_TTL = timedelta(days=3)

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage" if not DEBUG else "django.contrib.staticfiles.storage.StaticFilesStorage"},
}

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
    "loggers": {"django.db.backends": {"level": "WARNING"}},
}
