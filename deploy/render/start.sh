#!/bin/sh
# Start-up for the single free Render service: database, storage, demo data,
# then Django (private, 127.0.0.1:8000) and the Next.js app (public, $PORT).
set -e
cd /app
python manage.py migrate --noinput
python manage.py ensure_storage || echo "WARNING: storage set-up failed; check the S3_* values."
if [ "$SEED_DEMO" = "true" ]; then
  python manage.py seed_dev || echo "WARNING: demo data was not created."
  python manage.py seed_showcase || echo "WARNING: the Project Harbour demo deal was not created."
fi

# One process with many threads: live notifications hold a thread each, and the
# free plan has 512 MB, too little for several Django processes.
gunicorn config.wsgi:application --bind 127.0.0.1:8000 --workers 1 --threads 32 \
  --worker-class gthread --timeout 330 --graceful-timeout 30 --access-logfile - --forwarded-allow-ips '*' &

cd /web
export HOSTNAME=0.0.0.0 PORT="${PORT:-10000}"
exec node server.js
