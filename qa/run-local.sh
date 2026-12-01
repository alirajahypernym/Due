#!/bin/sh
# Runs the end-to-end suite against the Render image on this computer, on a fresh
# database. Needs the docker compose stack up (Postgres 5442, Redis 6389, SeaweedFS 9010).
#   sh qa/run-local.sh
set -e
cd "$(dirname "$0")/.."
docker build -q -t due-e2e . >/dev/null
docker rm -f due-e2e >/dev/null 2>&1 || true
docker exec due-redis-1 redis-cli -n 7 FLUSHDB >/dev/null
docker exec due-postgres-1 psql -U due -d due -q -c "DROP DATABASE IF EXISTS due_e2e" -c "CREATE DATABASE due_e2e" >/dev/null
SK=$(grep ^S3_SECRET_KEY backend/.env | cut -d= -f2-); AK=$(grep ^S3_ACCESS_KEY backend/.env | cut -d= -f2-)
PW="E2e-$(date +%s)-pass"
docker run -d --name due-e2e -p 10092:10000 \
  -e DJANGO_SECRET_KEY=e2e-only -e DATABASE_URL=postgres://due:due@host.docker.internal:5442/due_e2e -e REDIS_URL=redis://host.docker.internal:6389/7 \
  -e CELERY_TASK_ALWAYS_EAGER=true -e EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend -e TRUSTED_PROXY_COUNT=1 -e ENFORCE_PAID_FEATURES=false \
  -e SEED_DEMO=true -e DEV_SEED_PASSWORD="$PW" -e RENDER_EXTERNAL_URL=http://localhost:10092 \
  -e S3_ENDPOINT_URL=http://host.docker.internal:9010 -e S3_PUBLIC_ENDPOINT_URL=http://localhost:9010 -e S3_BUCKET=due-e2e -e S3_REGION=us-east-1 \
  -e S3_ACCESS_KEY="$AK" -e S3_SECRET_KEY="$SK" -e S3_CONDITIONAL_WRITES=false due-e2e >/dev/null
until curl -s -o /dev/null -w '%{http_code}' http://localhost:10092/login | grep -q 200; do sleep 2; done
backend/.venv/bin/python qa/e2e.py http://localhost:10092 due-e2e "$PW"
