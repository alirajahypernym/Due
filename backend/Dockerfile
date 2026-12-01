# The Due API, Celery worker and one-off tasks (migrate, migrate_legacy).
# No .env is copied in: configuration comes from the task's environment and
# AWS Secrets Manager (a legacy finding was a .env baked into the image).
FROM python:3.13.9-slim-bookworm AS base

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 XDG_CACHE_HOME=/tmp/cache

# WeasyPrint (PDF reports) needs pango; libpq for psycopg is bundled in the wheel.
# LibreOffice (writer, impress) renders Word and PowerPoint files to PDF for the viewer.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
    libreoffice-writer-nogui libreoffice-impress-nogui fonts-liberation2 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .
RUN DJANGO_SECRET_KEY=build DATABASE_URL=sqlite:///tmp/x python manage.py collectstatic --noinput \
 && useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin due \
 && chown -R due /app/staticfiles
USER 10001

EXPOSE 8000
# Threads, not async workers: each live-notification stream holds one
# thread for up to five minutes (STREAM_SECONDS), so 4 x 32 threads serve
# about a hundred open tabs per task. Scale tasks, not threads, beyond that.
# PORT, GUNICORN_WORKERS and GUNICORN_THREADS let a smaller host (Render) run fewer.
CMD ["sh", "-c", "exec gunicorn config.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers ${GUNICORN_WORKERS:-4} --threads ${GUNICORN_THREADS:-32} --worker-class gthread --timeout 330 --graceful-timeout 30 --access-logfile - --forwarded-allow-ips '*'"]
