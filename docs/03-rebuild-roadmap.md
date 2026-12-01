# Rebuild roadmap

Scope is the union of production (legacy v0.0.28) and the v3 branch's improvements. Each phase ends with something runnable and tested.

| # | Phase | Status |
|---|---|---|
| 1 | **Foundation:** Docker infra, Django/DRF and Next.js scaffolds, design tokens, app shell; email sign-up with verification, sign-in, password reset, profile, notification settings; organizations (onboarding wizard, switcher, members, roles, seats, invitations, last-owner rule); projects (6 kinds, transaction types, target date, archive/restore, delete, visits/recent); teams with permission switches and deal side | **Done**: 15 API tests, type-checked, checked in the browser |
| 2 | **Data room:** folders, presigned create-only uploads, folder upload, VDR index import (XLSX: map, review) and export, move/rename, soft delete with restore, placeholders, per-item access, reviewer assignment, document types (55), search, activity log with view duration and export, zip downloads (Celery, 2 GB parts, live progress), watermarked viewer | **Done**: 21 API tests (36 total). Checked in the browser: uploads, PDF/CSV viewer with watermark, zip, activity log |
| 3 | **Review engine:** question bank (2,302 system questions, 13 answer types, collections, defined terms), review templates per document type, split-screen review, form values, key-issue rules (86) that suggest risks, rejected suggestions; **Risk register** (20 fields, owners, documents, comments) | **Done**: 13 API tests (49 total), the real system library loaded. Checked in the browser: review, suggestions, register, library |
| 4 | **Requests (RFI):** numbered per project, categories and sub-categories, priority, assignees, audience by team, answers (public/private) with approval that resets on edit, follow, @mentions, reminders with confirmation, Excel import with priority/category mapping and blank-row checks, export, vendor questionnaires (SAQ), RFI dashboard and analysis (weights, scores), AI auto-answer with citations | **Done** except AI auto-answer: 15 API tests (64 total). Checked in the browser |
| 5 | **Templates & reports:** v2 page builder (container, text, table bound to collections, image; rules; reference tokens), 60 system templates, report chapters, generated reports with comments and defined terms, PDF export, sanitized HTML | **Done**: 14 API tests (78 total). Checked in the browser: builder, report, comments, answers panel, PDF and Word |
| 6 | **Tasks, Knowledge management, Vendors, Billing, Notifications, Admin:** tasks (board, comments, links, follow); document sets and questionnaire sets; vendor/supplier management with bulk import; Stripe (server-priced checkout, portal, seats, idempotent webhooks, downgrade on cancel); notification emails and the realtime SSE feed; Django admin with 2FA and an audit trail; passkeys and TOTP | **Done**: 27 API tests (105 total). Checked in the browser: board and drag-and-drop, task sheet, live notifications, knowledge attach and copy, billing, two-step sign-in |
| 8 | **Parity pass:** every call the legacy web app makes mapped to the rebuild (`docs/05-parity.md`), and the gaps built: supply chains, entities, guided project set-up, Google sign-in, Word/PowerPoint preview, library editing, trial limits and "Pick a plan", questionnaire submission, logo and cover images, folder assignment, bulk invites, project copy; plus the two issues the previous developer raised and data room speed at 10,000 files | **Done**: tests below, checked in the browser |
| 7 | **Migration & launch:** migrator from the production v0.0.28 database (ids preserved: 21-character nanoids), S3 object relocation, full QA pass against all known defects, AWS deployment (ECS, RDS, S3, SES, ElastiCache) | **Done** except the AWS apply and the cutover itself, which need your AWS account and production access: 12 tests (115 total). Migrator rehearsed against the v0.0.28 schema; both images built and smoke-tested; Terraform validates |

## Carried over from phase 2

- ~~Word/PowerPoint preview~~: built in the parity pass.
- Download/upload alert emails to the project's Managers (v3 announcements), which arrive with the notifications work in phase 6.

## Carried over from phase 3

- Project-level questions (385 "project details" and 51 "defined term" questions) are stored and answerable through the API. Their screens arrive with reports in phase 5, where they fill the report.
- Template editing (the page builder) is phase 5. Templates are browsable now, and the library's own questions can be added.
- "Raise an RFI from this document" in the review screen arrives with requests in phase 4.
- System templates are matched to document types by name (43 of 45 review summaries; "Other - Review Summary" is the fallback for untyped files). Production keeps its system templates unlinked, and its mapping table holds other organizations' copies, so it was not used.

## Home dashboard (after phase 4)

`GET /api/v1/dashboard` (range 4w/12w/26w, optional project filter) computes everything with the caller's own access: per-project progress, weekly throughput, requests by status, risks by level and category, what needs the caller, deadlines and recent activity. The home page shows it as KPI tiles with sparklines and period deltas, a throughput chart (requests or documents, with a table view), a requests-by-status donut, a project progress table with expandable drill-downs, a risk breakdown, "Needs you" tabs, a deadline rail and an activity feed. Every figure links to the filtered page behind it: the requests, review and risk pages now read `status`, `assignee=me`/`assigned=me` and `level` from the URL. `manage.py seed_demo` (DEBUG only) seeds three projects with 12 weeks of history to see it populated.

## Phase 7: what was built

- **Migrator** (`manage.py migrate_legacy`, `apps/legacy/migrator.py`): reads the production database (v0.0.28) read-only and copies it here with every id kept. Some legacy tables default to 36-character UUIDs, so id columns are now 40 characters. Steps run in dependency order, each in its own transaction. `--dry-run` rolls everything back, `--org` rehearses one organization, and a second run only adds what changed.
- **How legacy data maps:**
  - **Passwords:** legacy bcrypt hashes verify (`LegacyBcryptHasher`) and are upgraded to Argon2 at the first sign-in.
  - **Project roles** become teams: full access gets every switch, edit can raise requests, view only sees what's shared.
  - **Per-person document grants** become one-person teams holding exactly those grants.
  - **Data room:**
    - Folders and files keep their tree.
    - Live items inside a deleted folder move to the root and are flagged.
  - **Answers:**
    - The collection row is read from the legacy `ref` (`project[/document][/row]/question`).
    - When legacy holds duplicate answers, the newest wins.
    - Collection values `{items, keepEmpty}` become lists of row ids.
  - **Risk statuses:** NEW → Open; INTERNAL_REVIEW, REVIEWED and CLIENT_REVIEWED → In progress; CLIENT_APPROVED → Closed.
  - **Tasks:** both legacy task tables are migrated (`tasks` and `todo_tasks`), with P1–P4 priorities mapped.
  - **Vendors** take their name and email from their user.
  - **Numbering:** request numbers, risk references and task numbers continue after the highest migrated one.
- **Report:** every step's counts, a "Compared" table (legacy rows beside the new ones) and a "Needs attention" list, for example emails that differ only in case, v1-only templates, unknown statuses and missing parents.
- **Not carried over:** sessions (everyone signs in again), the email queue, logs, AI chats, auto-answer jobs and alerts.
- **Files** (`manage.py relocate_objects`): copies every object the migrated rows point at, keeping keys. It uses server-side copy within one AWS account and streams otherwise. It skips what's already copied and reports what's missing at source. It then reads each migrated questionnaire set's spreadsheet into questions. `--stripe-sync` reads migrated subscriptions from Stripe.
- **Production images:**
  - **API:** Python 3.13 slim, with pango for PDFs. It runs gunicorn with gthread workers, as a non-root user, with no `.env` inside.
  - **Web:** Next.js standalone, non-root.
  - Both were built and smoke-tested.
- **AWS** (`infra/terraform`, validated):
  - **Network:** a VPC over 2 AZs with NAT and an S3 endpoint.
  - **Database:** RDS Postgres 17 (Multi-AZ, encrypted, SSL forced, password managed in Secrets Manager).
  - **Redis:** ElastiCache with TLS and auth.
  - **Files:** S3 (private, KMS, versioned, TLS-only, CORS for the app's origin, lifecycle for zip parts).
  - **Registry and email:** ECR (immutable tags, scan on push) and SES (DKIM, TLS required, suppression list).
  - **Load balancer:** HTTPS only on TLS 1.2+, with /api and /admin going straight to the API. /admin is allowed only from `admin_cidrs`.
  - **WAF:** managed rule sets and a rate limit on sign-in.
  - **ECS Fargate:** api, worker and web services with circuit-breaker rollback and CPU autoscaling, plus a one-off "manage" task.
  - **Alarms and access:** CloudWatch alarms to SNS, and IAM task roles with GitHub OIDC for deploys.
- **CI/CD** (`.github/workflows`), with every action pinned to a commit SHA:
  - **CI:** tests, migration drift, type-check, build and image builds.
  - **Deploy:** on a version tag it pushes images, runs migrations as a one-off task and rolls the services.
- **Production settings:**
  - database credentials from the RDS secret
  - WhiteNoise for the admin's static files
  - SES email through the task role
  - `/healthz` answered before host validation (the load balancer calls tasks by IP)
  - HSTS preload
  - the client address taken from the load balancer's hop only, which fixes a forged `X-Forwarded-For` getting past the admin allow-list (found in this phase)
- **QA pass** (`docs/04-qa-pass.md`): all 85 known defects checked, 81 fixed with evidence. It added page titles everywhere (N8), a styled 404 (O10), confirmation for single reminders (M6), and regression tests for the auth rate limit, hidden internal errors, template-assignment permissions and security headers.
- **Runbook** (`infra/README.md`): first-time setup, deploys, one-off commands, and the cutover with rehearsal, go/no-go and rollback.

## Parity pass (30 Nov 2026)

What was missing when every legacy call was checked, and is now built:

- **Supply chains:** suppliers behind each vendor, in tiers, with ISO 9001/14001 and OHSAS 18001 certificates. There's an import from CSV or XLSX, and "send questionnaire" to chosen suppliers. Legacy's suppliers, relationships and certificates are migrated.
- **Entities:** the parties to a project, as records. 237 system review questions ask for them; reviews pick them, reports name them, and "Customize export" prints the chosen details. Legacy entities are migrated with their ids, so existing answers keep pointing at them.
- **Guided set-up** for Send questionnaires, Answer questions and Self assessment (assessment type and applicable laws are stored and migrated). The legacy MDS transaction type maps to "Supply chain due diligence"; SELF_ASSESSMENT was added.
- **Questionnaire submission:** vendors submit each questionnaire, and managers see who has. Legacy submissions are migrated, and requests remember the questionnaire set they came from.
- **Library editing:** questions (edit, duplicate, delete) and key issues (create, edit, duplicate, delete).
- **Trial limits as in legacy:** report downloads and new library key issues need a plan, enforced on the server. There's a "Pick a plan" prompt and a banner for the last 5 days.
- **Sign in with Google** (`GOOGLE_CLIENT_ID`).
- **Word and PowerPoint preview:** a Celery task renders the file with LibreOffice, which is now in the API image.
- **Smaller items:** organization logo, project cover image and review date; assigning a whole folder for review; inviting several people at once; `manage.py copy_project` (legacy MigrateProject).
- **Before launch:**
  - The migrator skips project roles of people who already left the organization (the "rejoin" gap).
  - The admin login is rate limited.
  - Large tables are read in batches.
  - Large rooms are faster: each request now loads a lean copy of the tree and fills in details only for what's shown. With production settings on a laptop (10,000 files, 5 bidder teams), data room pages take about 45–50 ms, request pages 50–80 ms, light pages 4–18 ms. 50 people opening heavy pages at the same instant took about 1 s each on 4 server processes; size production with one gunicorn worker per vCPU.

## Still open

- Applying the Terraform and running the cutover. Both need your AWS account, a production snapshot and read access to the legacy bucket.
- A side-by-side timing run against the live app on production-sized data (needs that environment).
- The AI features (auto-answer, analysis, classification), by decision.
- Nice-to-haves that legacy didn't have either: org-wide search, a column picker for request exports, drag-and-drop in the template builder.

## Phase 6: what was built

- **Tasks** (`/projects/{p}/tasks`, overview at `/tasks`): numbered per project, never reused. A four-column board (To do, In progress, Ready for review, Done) with drag-and-drop, plus a list view. Assignees can move a task up to Ready for review; the creator or someone with manageAllTasks approves (Done) or reopens it. Tasks link to documents, requests and risks, and each person only sees the links they can open. Comments with @mentions, followers, history, archive and restore. People without viewAllTasks see the tasks they created, are assigned to or follow; clients and vendors only see tasks they created or are assigned.
- **Notifications:** one `notify()` (apps/notifications/services.py) applies each person's settings (everything, mentions only or nothing; email; own activity), stores the in-app notification, pushes it to open tabs over Redis and server-sent events, and queues the email after the transaction commits. Requests, tasks, upload alerts (one summary per burst, to the project's managers: carried over from phase 2) and failed payments use it. The bell has All, Unread and Mentions tabs, and new items arrive as toasts.
- **Knowledge** (`/knowledge`): document sets are versioned. Uploading a file with an existing name supersedes it and keeps the history. Attaching a set copies its files into a folder of the project's data room on the storage server, so nothing is uploaded again. "Copy new files" brings a project up to date, and detaching moves the folder to the data room's trash. Questionnaire sets are edited inline or imported from a spreadsheet (template provided). Attaching one raises its questions as requests, optionally to a vendor. Sending the same version to the same project twice needs a confirmation.
- **Vendors:** a supplier page (`/settings/vendors/{id}`) shows the projects a vendor is part of and their outstanding questionnaires.
- **Billing** (`/settings/billing`, Stripe): fixes legacy N1 and N2 (the page never errors, and plans are always listed). The server picks the price, and the seat count is never below seats in use. Webhooks are signature-checked and recorded, so a retried event is applied once and an older event never overwrites a newer one. A subscription for another customer is ignored. Cancellation makes the organization read-only, with data intact and no fresh trial. Payment failures notify owners and admins. Seat changes are prorated, and Stripe's portal handles cards, invoices and cancelling.
- **Sign-in security:**
  - Authenticator-app codes (TOTP): the secret is encrypted at rest, and each code works once.
  - Ten single-use recovery codes.
  - Passkeys (WebAuthn): they can stand in for the code, or sign in on their own.
  - Every sign-in path asks for the second factor, including the email link and password reset.
  - Wrong codes end only that attempt (five tries), so an attacker can't lock the owner out.
  - Removing a factor or making new recovery codes asks you to confirm it's you if you haven't in the last ten minutes.
  - A list of where you're signed in, with sign-out per device. Password changes and resets sign other devices out.
- **Admin and audit:** the Django admin asks staff for their password and an authenticator code; an ordinary app session isn't enough. It answers only from `ADMIN_ALLOWED_NETWORKS`. Sign-ins, failed sign-ins, admin changes, security changes, billing events, member and role changes and project deletions go into `audit_events`. The table is append-only in the app, in the admin and in Postgres itself (a trigger). Support can remove a lost authenticator, and end sessions, from the admin.
- `manage.py seed_work` (DEBUG only) adds demo tasks, notifications and a questionnaire set.

## Carried over from phase 6

- Org-wide search (a v3 idea, not in legacy).
- ~~The legacy "Pick a plan" paywall~~: built in the parity pass (legacy gated report downloads and new library key issues).
- Log viewing in the admin: production logs go to CloudWatch (phase 7).
- Typing "@" inline in comments: mentions are inserted from the @ menu, as in requests.

## Phase 5: what was built

- **Reports are rendered, not stored.** `GET /projects/{p}/reports` is the outline: chapters, then templates, then the documents each one reviewed. Project-wide templates come first. Each section is rendered on the server from the template and the answers. A document's answer is used first, then the project's. Collections repeat, rules hide blocks, and anything unanswered reads "None identified". Template HTML is sanitized with nh3 when it is saved and again when it is rendered, and every answer is escaped. This fixes legacy's stored XSS.
- **Chapters:** a template's own chapters win. Otherwise the document type decides, for example a lease goes under Real Estate (`DEFAULT_CHAPTER` in `apps/reports/services.py`), because production's system templates carry no chapters.
- **Export:** PDF via WeasyPrint has a cover, contents with page numbers, running chapter headers and page counters. It fetches nothing except inline images. Word export uses python-docx. Both cover the full report or one section.
- **Comments:** each comment belongs to a section (template + document), can be resolved and reopened, and open counts show in the outline. Clients and vendors can't open reports.
- **Project details:** one form for the project-level questions and defined terms the report quotes. Answering one fills every section.
- **Template builder** (`/library/templates/{id}`): pages; sections (stacked or side by side); text with inline editing (Tiptap) and **Insert answer** tokens; tables with header rows, sizing, and rows that repeat per collection entry; images up to 1 MB; "Show when" rules; autosave; undo/redo; preview. Built-in templates are read-only and can be copied. Settings cover kind, document types, chapters and priority.
- `manage.py seed_answers` (DEBUG only) answers the demo projects' reviews and project details, so reports look real.

## Carried over from phase 5

- ~~Entities and "customize export"~~: built in the parity pass.
- The builder has no drag-and-drop yet (blocks move with up/down) and no per-template theme editor. Saved themes are kept and validated.
- DOCUMENT data sources (a table row per document of a type) render in reports. The builder only offers collection repeats.

## Carried over from phase 4

- **AI auto-answer with citations**: this needs a model provider and key. The plan is the Claude API over text extracted from the data room (PDF, Word, Excel), with each suggested answer citing its document and page. It stays a suggestion until someone posts it.
- @mentions are inserted from the @ menu in the composer. Typing "@" to open the list inline comes with the shared rich-text editor in phase 5.

## Design direction: "Counsel" (from phase 4)

The UI deliberately departs from the old platform: an ink-navy frame around a paper canvas, Instrument Serif for titles and figures, Geist for the interface, Geist Mono for references, a ⌘K command palette, and status ledgers that double as filters. The brand blue #396cda stays the one accent.
