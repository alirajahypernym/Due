# Due as ONE service, for Render's free plan (a test version for the customer).
# The Next.js app is public and proxies /api to Django on 127.0.0.1 inside the
# same container; background jobs run inline (no worker on the free plan).
# Built from the repository root: docker build .  (Render finds it here by default.)

FROM node:22.21.1-bookworm-slim AS web
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 DUE_API_ORIGIN=http://127.0.0.1:8000
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ .
RUN npm run build

FROM python:3.13.9-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1 \
    XDG_CACHE_HOME=/tmp/cache HOME=/tmp NEXT_TELEMETRY_DISABLED=1 NODE_ENV=production
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
    libreoffice-writer-nogui libreoffice-impress-nogui fonts-liberation2 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=web /usr/local/bin/node /usr/local/bin/node

WORKDIR /app
COPY backend/requirements.txt .
RUN pip install -r requirements.txt
COPY backend/ .
RUN DJANGO_SECRET_KEY=build DATABASE_URL=sqlite:///tmp/x python manage.py collectstatic --noinput

COPY --from=web /app/.next/standalone /web
COPY --from=web /app/.next/static /web/.next/static
COPY deploy/render/start.sh /start.sh
RUN chmod 755 /start.sh && useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin due && chown -R due /app/staticfiles
USER 10001
CMD ["/start.sh"]
