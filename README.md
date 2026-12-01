# Due: rebuild

A rebuild of the Due due-diligence platform (app.doitwithdue.com) on Django + DRF, Next.js and PostgreSQL. It covers every feature of the live production app (legacy API v0.0.28) plus the platform improvements from the unreleased v3 branch. `docs/05-parity.md` maps every legacy feature to where it lives here; see `docs/` for the rest of the analysis.

```
Due/
├── backend/            Django 5.2 + DRF API (Python 3.13)
├── frontend/           Next.js 16 App Router (React 19, Tailwind 4, Base UI, Motion)
├── docker-compose.yml  Local Postgres, Redis, S3 (SeaweedFS), Mailpit
├── docs/               Feature inventory, legacy analysis, roadmap, QA pass, parity with legacy (05-parity.md)
└── legacy/             Read-only clones of the four Go/Next repos (reference only)
```

## Run it locally

You need Docker Desktop, Python 3.13 and Node 24.

```bash
docker compose up -d
```

```bash
cd backend && python3.13 -m venv .venv && .venv/bin/pip install -r requirements.txt && cp -n .env.example .env
```

```bash
cd backend && .venv/bin/python manage.py migrate && .venv/bin/python manage.py seed_dev
```

```bash
cd backend && DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib .venv/bin/python manage.py runserver 8010
```

```bash
cd backend && DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib .venv/bin/celery -A config worker -l info --pool threads --concurrency 4
```

The worker builds zip downloads and sends email. On macOS use `--pool threads`, because the default process pool crashes under Python 3.13's spawn start method. Linux in production can use the default pool.

PDF reports use WeasyPrint, which needs pango (`brew install pango` on macOS; `libpango-1.0-0 libpangoft2-1.0-0` in the Linux image). On macOS, `DYLD_FALLBACK_LIBRARY_PATH` lets Python find Homebrew's libraries. Without it, everything except PDF export works.

To see the dashboard, reports, tasks and knowledge with realistic data (development only):

```bash
cd backend && .venv/bin/python manage.py seed_demo && .venv/bin/python manage.py seed_answers && .venv/bin/python manage.py seed_work
```

```bash
cd frontend && npm install && npm run dev
```

Then open http://localhost:3010. The seeded sign-in is `DEV_SEED_EMAIL` / `DEV_SEED_PASSWORD` from `backend/.env`.

| Service | URL |
|---|---|
| Web app | http://localhost:3010 |
| API (also proxied at `/api` by the web app) | http://localhost:8010/api/v1 |
| API reference (OpenAPI) | http://localhost:8010/api/docs/ |
| Django admin | http://localhost:8010/admin/ (`manage.py createsuperuser`, then set up an authenticator app for that account in Due under Account → Security: the admin asks for its code) |
| Mailpit, every email sent locally | http://localhost:8035 |
| Postgres | localhost:5442 (due/due) |
| S3 API (SeaweedFS; bucket and CORS created by `manage.py ensure_storage` / `seed_dev`) | http://localhost:9010 |

### Optional settings (`backend/.env`)

| Setting | What it does |
|---|---|
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Turn on online billing. Without them the billing page explains that checkout is off. |
| `STRIPE_PRICE_TEAMS_MONTH`, `STRIPE_PRICE_TEAMS_YEAR` | The Stripe price ids for the Teams plan. The server picks the price; the browser only names a plan and an interval. |
| `BILLING_TEAMS_MONTH_CENTS`, `BILLING_TEAMS_YEAR_CENTS`, `BILLING_CURRENCY` | The prices shown on the billing page. They must match the Stripe prices. |
| `WEBAUTHN_RP_ID` | The host passkeys belong to. Defaults to the host of `FRONTEND_URL`. |
| `GOOGLE_CLIENT_ID` | Turns on "Sign in with Google" (the web client id from Google Cloud; use the one the legacy app had so existing Google accounts keep working). Empty hides the button. |
| `ADMIN_ALLOWED_NETWORKS` | Comma-separated CIDRs allowed to reach `/admin/`. Empty allows any address in development; production defaults to localhost only. |

Point Stripe's webhook at `/api/v1/billing/webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `invoice.payment_failed`. Locally: `stripe listen --forward-to localhost:8010/api/v1/billing/webhook`.

Live notifications use server-sent events (`/api/v1/notifications/stream`). Each open tab holds one connection for up to five minutes, then reconnects. In production, run the API under an ASGI or threaded server with enough workers for those connections, and keep proxy buffering off for that path.

## Deploying and migrating

Production runs on AWS (ECS Fargate, RDS, ElastiCache, S3, SES); see [infra/README.md](infra/README.md) for setup, deploys and the cutover from the legacy platform. The legacy migrator is `manage.py migrate_legacy` (database) and `manage.py relocate_objects` (files); both read `LEGACY_*` settings and are safe to re-run.

## Tests

```bash
cd backend && DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib .venv/bin/pytest
```

```bash
cd frontend && npm run typecheck
```

## How it fits together

- **One origin for the browser.** The web app proxies `/api/*` to Django, so the `due_session` cookie is first-party (HttpOnly) and CSRF uses the `due_csrf` cookie echoed in `X-CSRFToken`. On AWS the load balancer routes `/api` the same way.
- **Tenancy is enforced server-side.** The active organization lives in the session but is re-checked against a live membership on every request. A project the caller can't reach answers 404.
- **Access inside a project is by team.** Each project has a protected Managers team. Other teams carry permission switches and a deal side (sell, buy or neutral), which keeps the legacy sell-side/buy-side rules.
- **Errors** are always `{code, message, fields?}`. A 401 means only "no session"; everything else uses 403, 404 or 409.
- **Design system.** v3's `DESIGN.md` language (Inter, Bricolage Grotesque headlines, `#396cda`, hairlines, the Due ring) with Emil Kowalski's motion rules: custom ease-out curves, sub-300ms UI motion, press feedback, and support for reduced motion.
