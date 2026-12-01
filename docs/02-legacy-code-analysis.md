# Due — Legacy Code Analysis & Rebuild Architecture

Date: 24 Nov 2026. This is based on the four DueSoft repositories, cloned read-only into `legacy/` (the GitHub token is not stored in any remote). The live API was checked at `api.app.doitwithdue.com/healthz`.

## 1. Main finding: production and `main` are two different products

| | **Production (what customers use)** | **`main` branch ("v3", not live)** |
|---|---|---|
| API version | **v0.0.28** (6 Nov 2026), checked live via `/healthz` | v3.0.6 (23 Nov 2026) |
| API style | JSON-RPC `POST /rpc`, gorm | REST `/v3/*` (168 routes), sqlc, "gas" modules |
| Web app | Pages Router (`src/pages`), swr, RPC | App Router under `/nx`, React Query |
| Reference checkout | `legacy/DueAppApi-rpc` (tag v0.0.28), `legacy/DueWebApp-prod` (v0.0.30) | `legacy/DueAppApi`, `legacy/DueWebApp` |

A cutover to v3 was planned for 14 Nov ("maintenance window") but has not happened. Production still answers `/rpc` and returns 404 for `/v3/*`.

### What v3 adds (real, backed by the API)
- **Auth:** magic link, passkeys, TOTP 2FA with recovery codes, re-authentication for sensitive actions, session list and revoke, account deletion, profile photo.
- **Orgs:** proper invitation lifecycle (accept, decline, revoke, resend, received invitations), logo, editable settings, delete org.
- **Projects:** slugs, archive and restore, "recent", visits, reminders.
- **Teams:** project teams with team-to-team access rules, replacing fixed sell/buy roles.
- **Data room:** soft delete with **restore**, **placeholders** (expected documents), move, search, create-only uploads, per-item access, folder trees, zip jobs.
- **RFIs:** numbered per project, **follow**, **@mentions**, audience (who sees it), reopen, reminders, categories, people.
- **Tasks:** numbered, comments, follow, mentions, links to RFIs and documents, approve and reopen, archive and restore, shares.
- **Org-wide search.** Feature flags and plan limits (`limit_plans`, `limit_packs`). Stripe portal, invoices and payment method.
- **Design system:** `docs/DESIGN.md`, a mature, opinionated design language (one surface, hairlines, the "Due ring" deadline mark, Bricolage Grotesque headlines, compact Linear-style controls).

### What v3 does **not** have (still only in production)
These v3 web pages exist only as **mock UIs** behind `mockTabsEnabled`: Risks, Reports, Review, Discussion, Templates, Audit. The legacy features below have **no v3 API at all**:
- Question bank (2,302 questions, 13 types, collections, defined terms)
- Template engine v1/v2 (60 system templates, page builder, report chapters, document-type mapping)
- Document review checklists and form values (`form_values`, `CompleteDocumentReview`, view-duration tracking)
- Key-issue library and the **suggestion engine** (conditions over form values), the project risk register, key-issue comments, rejected suggestions
- Reports (generated from templates and answers), report comments, defined terms, entities, applicable laws
- Vendors and suppliers (certificates, relationships), questionnaires (SAQ) sent to vendors, the vendor RFI dashboard and analysis (weights, scores)
- Knowledge management: versioned document sets and questionnaire sets attached to projects
- **AI assistant:** a knowledge base per project, RFI auto-answer with **citations**, AI chat (`ai_assistant_chats`)
- Project types: self-assessment, answer-questionnaire, custom questionnaire, tender
- Data room: document-set attachment, cached listings (Valkey)

**Conclusion.** Neither codebase alone is the spec. The rebuild target is the **union**: every legacy production feature, plus the v3 platform improvements (security, teams, restore, mentions, tasks, 2FA and the rest). Where they conflict, v3's behaviour wins, because it is the team's own corrected design.

## 2. Domain inventory → Django apps

| Django app | Legacy RPC service (loc) | v3 module (loc) | Key tables |
|---|---|---|---|
| `accounts` | auth_api, account | auth (11.5k) | users, sessions, passkeys, 2FA, magic links, notification settings |
| `orgs` | orgs (1.3k) | orgs (8k), onboarding | organizations, memberships, invitations, logo |
| `billing` | subscriptions | subscriptions (6k), limits | subscriptions, stripe_events, limit_plans/packs |
| `projects` | projects (5.6k) | projects (4.5k) | projects, visits, reminders, alerts, entities, applicable laws |
| `teams` | (project roles) | teams (5.3k) | project_teams, team access, team members |
| `dataroom` | documents (7.3k), activity_tracking | dataroom (18.9k) | items/folders/files, uploads, access, assignments, activity, zip jobs, deletions |
| `qbank` | qbank | — | questions, choices, collection items |
| `templates` | templates | — | templates (v2 pages JSON), chapters, document-type links |
| `review` | documents.review, projects.form values | review (stub) | form_values, review status, view duration |
| `risks` | keyissues, projects.key issues | (mock) | key_issue templates and conditions, project risks, comments, rejections |
| `rfi` | rfis (6.4k) | rfi (15k) | rfis, responses, citations, categories, followers, mentions, reminders, weights |
| `tasks` | tasks, todo | tasks (11k) | tasks, comments, assignees, links, followers |
| `vendors` | vendors (1.7k) | — | vendors, suppliers, certificates, relationships, questionnaire tracking |
| `knowledge` | knowledge_management (3.1k) | — | document sets and questionnaire sets (versioned, owners) |
| `reports` | reports | (mock) | report comments, defined terms, rendering |
| `ai` | aiassistant | — | knowledge base, RFI auto-answer jobs, chat |
| `activity` | activity_tracking | (audit mock) | activity and audit log |
| `notifications` | email_jobs | notifications, events (SSE) | email queue, preferences, realtime events |
| `search` | documents.Search | search | Postgres full-text |

Schema sizes: legacy has **≈95 tables** (115 migration files) and v3 has **62 tables**. The full table lists are in the migrations of each checkout.

## 3. Known defects carried into the rebuild's test plan

Taken from `docs/KNOWN_ISSUES.md` in each repo (production and v3), the QA doc, and my walkthrough (`01-feature-inventory.md` §4). Each one becomes a regression test in the rebuild:

- **Tenancy:**
  - The session org is not re-checked against membership.
  - RFI assignees are not checked for membership.
  - Removed or re-roled clients' responses leak to the other side.
  - Every viewer sees each RFI's accepted answer.
  - Removed members keep team memberships.
- **Data room:**
  - Zip-slip through names.
  - Upload links can replace files.
  - Empty-file uploads are not bound to their length or type.
  - Content is hard-deleted instead of archived.
  - Events still reach members of a deleted org.
- **Auth:**
  - Magic link and Google sign-in skip 2FA.
  - Wrong codes from any session lock the owner out.
  - Timing differences reveal which emails have accounts.
  - Lockout can be abused to deny service.
  - No support path for a lost 2FA device.
- **Billing:**
  - Price and seat count come from the client.
  - The webhook has no idempotency.
  - Cancellation does not downgrade.
  - A rollback can grant a trial.
  - `GetPlans` returns nothing and `GetSubscription` returns 500 (seen live).
- **Web:**
  - Unsanitised report HTML allows stored XSS.
  - No security headers.
  - Screens are guarded only on the client.
  - `.env` would be baked into the Docker image.
  - Plus the 9 critical, 17 major and 18 minor QA findings.
- **Admin:**
  - Open to the internet.
  - No session revoke.
  - Admins can purge logs.
  - Log bodies are emailed.
  - No throttle on the login link.
- **Infra:**
  - TLS 1.0 and 1.1 are accepted.
  - The DB URL is in plain env.
  - Long-lived AWS keys.
  - Unpinned CI actions.
- **Moderation:** free text and uploaded files are not checked.

## 4. Rebuild architecture

**Database: PostgreSQL 17.** This is unchanged from the earlier recommendation, and the code confirms it:
- Both legacy schemas are deeply relational, with permission joins and tenancy keys everywhere.
- Template pages and form values fit cleanly in JSONB.
- The data migration from production is Postgres to Postgres.

**Backend:**
- Django 5.2 LTS, DRF, drf-spectacular (OpenAPI is the frontend's contract, as v3 already treats it).
- Celery + Redis: zip builds, email queue, reminders, OCR and previews, AI jobs.
- S3 presigned uploads (create-only, content-length bound).
- Server-sent events over Redis pub/sub.
- django-allauth (Google, magic link), WebAuthn and TOTP 2FA.
- Tenancy is enforced by one queryset layer (`OrgScopedManager`) plus object permissions. The org id is never read from the request body.

**Frontend:**
- Next.js 16 (latest patched) App Router, TypeScript, Tailwind v4, shadcn on Base UI (as today).
- TanStack Query and Table, react-hook-form with zod, Motion.
- Generated OpenAPI client.

**Design:**
- Tokens come from production (`#396cda`, Inter) and are refined with v3's `DESIGN.md` (oklch neutrals, hairlines, Bricolage Grotesque headlines, the Due ring), pending the user's decision.

**Admin:**
- Django admin with 2FA, an audit trail, IP allow-listing and log viewing. This replaces the Go admin panel.
