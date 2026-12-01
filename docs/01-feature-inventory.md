# Due — Feature Inventory & Defect List (as-is)

Source: live walkthrough of app.doitwithdue.com on 24 Nov 2026 (owner account, org "Metis", Trial plan), every route in the web app's build manifest, the client's API method list extracted from the JS bundles, plus the two "Initial Understanding" docs and the QA Findings doc.

Nothing was created, edited or deleted during the walkthrough. Detail screens that need data (document viewer, RFI detail panel, risk rows) are taken from the QA doc and the Oct 20 understanding doc.

---

## 1. Platform shape

| Item | Current |
|---|---|
| Product | Multi-tenant due-diligence SaaS: data room + document review + RFI + risk register + report generation, for M&A, supply-chain/vendor DD, self-assessments and questionnaires |
| Web app | Next.js 16 (Pages Router, migrating to App Router), Tailwind, shadcn tokens on Base UI, Inter |
| API | Go, JSON-RPC at `api.app.doitwithdue.com/rpc` (+ `/v2/rpc`), a few REST routes under `/v1` |
| Auth | Server session cookie `due_ses`, active org stored on the session; email+password, Google sign-in, sign-up, password recovery |
| Storage | Postgres (single DB), Valkey cache, S3 with presigned URLs |
| Async | SQS → Lambda zip builder (2 GB parts) → `pg_notify` → SSE to the browser; SES email queue in the DB |
| Billing | Stripe subscriptions, seat-based, 30-day trial |
| Internal | Go admin panel (logs, alerting, admins) over OTLP |

## 2. Navigation map

**Sidebar:** Dashboard · Projects (expandable list of recent projects, Create Project, See all projects) · Organization Settings · User guides & onboarding (external link to userguides.doitwithdue.com). Collapsible, with an overlay mode on narrow screens.

**Top bar:** sidebar toggle · breadcrumb (Org › Projects › Project › Module) · user menu (name, email, current org, **Switch Organization**, Logout).

**Project tabs:** Dashboard · Data Room · RFI · Document Review · Risk Register · More ▸ (Reports, Settings).

**Routes that exist but are not linked in the nav** (found in the build manifest): `/templates`, `/templates/[id]`, `/templates/v2/[slug]`, `/templates/v2/[slug]/viewer`, `/qbank`, `/key-issues` (org-level library), `/knowledge-management/*`, `/supply-chains`, `/supply-chains/[vendorId]`, `/projects/[id]/tasks`, `/projects/[id]/rfi/dashboard`, `/projects/[id]/rfi/analysis`, `/projects/[id]/settings/{entities,defined-terms,scope-of-work}`, `/projects/[id]/onboard/details`, `/org/onboard`, `/account/settings/notifications`, `/org/settings/billing`.

## 3. Features by module

### 3.1 Authentication & account
- Email + password login, **Sign in with Google**, Create account (`/signup`), Forgotten password (`/recovery`), email confirmation.
- Privacy Policy / Terms links (marketing site).
- `/v1/auth/me` returns the user, global role (USER / platform admin) and memberships (org, role, pricing plan).
- **Multiple organisations per user**, with Switch Organization (`/v1/organizations/switch-organization`).
- **Notification preferences** (`/account/settings/notifications`): level (Everything / Mentions only / None), channel (Email), and "My own activity" toggle.
- Maintenance banner support (`--maintenance-banner-height` token).

### 3.2 Organisation onboarding (`/org/onboard`)
A 3-step wizard: 1) Organization name → 2) Team invitations → 3) Review.

### 3.3 Workspace dashboard (`/`)
- Date plus a time-of-day greeting ("Good evening, {name}!"), and "What's Due today?".
- **Create Project** cards: Blank, Mergers & Acquisitions, Document sharing, Complete Self Assessment, Send a questionnaire(s), Answer questions. Each calls a different create flow (`CreateProject`, `CreateSelfAssessmentProject`, `CreateAnswerQuestionnaireProject`).
- **Recent Projects** cards: cover image (gradient fallback), name, transaction type, creator avatar, created time, Open Project.

### 3.4 Projects (`/projects`)
- Project grid/list with search, Create Project.
- **Create Project** dialog ("Choose Project Type") shows the same six cards. Clicking a card creates `template-project-<date>` immediately, with no form.
- Project fields: name, slug, transaction type (**Asset sale, Share sale, IPO, Supply Chain Due Diligence, Tender, Questionnaire, Other**), industry, sector, client role, description, cover image (presigned upload), expected completion date, AI assistant status, created/last-accessed timestamps, team.
- **Edit Project Details** dialog (gear menu): cover upload, name*, transaction type*, expected completion date, industry. Values auto-save.
- **Delete Project**.

### 3.5 Project dashboard
- Details panel: Project name, Sector, Status (In Progress), Date created, Transaction type, Industry, Team avatars (with tooltip), Created by.
- Document progress: total / To be reviewed / In progress / Reviewed (`GetProjectMetrics`). Empty state is "No documents!" plus an Upload docs button.
- Project Description editor with Save.
- "What tasks do you want to do today?": 8 quick links (Create a Data Room, Assign document for review, Add team members, Review assigned documents, Submit an RFI, Create/customise a review template, Review/download a report, Review the Risk Register).
- "Questionnaire to be completed!" section, driven by `RFI.GetQuestionnaireStatusForUser` and `Vendors.GetVendorOutstandingQuestionnaires`.
- **Alerts** (`GetAlerts`, `MarkAlertAsSeen`).

### 3.6 Data Room
- **Setup empty state** offers three options: Upload Documents (multi-file drag & drop; PDF, PNG, JPEG, Word, Excel, email), Upload Folders (keeps the hierarchy), Import from Index (Excel).
- Toolbar: **Upload Documents ▸** (Create folder · Upload document · Upload folder · Import index), **See Activities**, **Export Index**, search, **filter by user**, column chooser, sort, pagination (100/page).
- Folders: create, rename, delete, nested breadcrumbs, `PrepareDirectoryStructure` for folder upload.
- Documents: presigned upload → `CreateDocument`, edit, delete (bulk), **set document type** (55 types), **assign reviewers** (to documents and whole folders: `AssignDirToUsers`), "document uploaded" notification.
- **Import VDR Index** wizard: Upload XLSX → Column mapping → Review → create the folder/document skeleton (`CreateFromIndex`).
- **Export Index** to Excel; **zip download** of folders/selection (async, chunked, live progress over SSE).
- **Per-item permissions** (`DataRoomPermissions.GetItemPermissions`).
- **Activity log** (`/data-room/activities`): user, related folder(s), related document(s), action, timestamp, **duration (view time)**; Export Log.
- OCR job status per document (`OcrJobStatus` column).
- Valkey cache for listings.

### 3.7 Document viewer & Document Review
- `/document-review`: "Your documents" table (Name, Type, Owner, Creation date, Assigned to), filter by user, column chooser.
- `/document-review/[document_id]`: split screen. Left side is the checklist/questionnaire for that document type (questions from the template, with guidance text). Right side is the in-browser viewer for PDF, images and Office files, **watermarked with the viewer's email and the Due domain**. Keyboard shortcuts panel.
- Answers are stored as **form values** (`SetFormValue`/`GetFormValues`) keyed by question reference.
- **Raise an RFI from the document.**
- **Key-issue suggestion engine:** each key-issue template has `suggestionConditions` (AND/OR, operators such as EQUAL_TO against a form value ref). When answers match, a risk is suggested or auto-added to the register. Suggestions can be rejected (`GetRejectedKeyIssues`), and the register counts found vs rejected.

### 3.8 RFI (Requests for Information)
- List: #, Request, Response, Actions. Search, Filters (status, assignee, …), sort, pagination, row selection and bulk actions, completion stats.
- **Create ▸** Create an RFI · Upload an RFI list (Excel: upload → column mapping → preview with per-row remove) · Import a Due template (`BulkCreateFromReportTemplate`, then pick a supplier) · Download RFI list template.
- Create form: Request* · Assessment criteria · Categories and sub-categories (created inline) · Related documents · Priority (High/Medium/Low) · Assignees.
- Detail panel: edit request text, status, priority, categories, assignees; **public and private responses and comments**; attachments (`AttachDocumentsToRfi`); approve (`ApproveRfis`); response visibility (`SetResponseVisibility`); send reminder; bulk assign/update/delete.
- Export / Customise export to Excel (field picker).
- **Vendor/questionnaire mode**: RFIs scoped to a vendor or questionnaire, and vendors submit a questionnaire (`SubmitQuestionnaire`).
- **AI auto-answer** for RFIs (`AI.RFIAutoAnswer`, with job status polling).
- **RFI Dashboard** (`/rfi/dashboard`): overall response rate; suppliers by risk (Low/Medium/High); total suppliers; questionnaires completed / in progress / not started; per-supplier table (SAQ, response rate, overall score, sent date, due date, status).
- **RFI Analysis** (`/rfi/analysis`): table of Request, Response, Assessment criteria, **Meets criteria, Risk rating, Weight, Notes, Recommendation**, which gives supplier scoring.

### 3.9 Risk Register (route `key-issues`)
- Table with 20 columns: Reference, Event, Risk, Critical success factors, Category, Causes, Controls, Consequences, Risk level, Maximum possible loss, Maximum probable loss, Actions, Status, Owners, Tolerance, Residual risk, Key risk indicators, Review date, Type of insurance, Documents, plus a row menu. Column chooser and pagination.
- **Add Risk** dialog has 6 sections:
  - Basic info: Event, Risk description, Category (Strategic / Operational / Financial / Compliance / Information Security / Other), Status.
  - Risk details: Causes, Controls, Consequences.
  - Assessment: Risk level, Residual risk, Max possible loss and Max probable loss (currency), Tolerance, KRIs.
  - Documents: related documents.
  - Review & management: Review date, Critical success factors, Owners.
  - Actions.
- Risks are created by hand or from the review suggestion engine; found and rejected counters.

### 3.10 Reports (`/reports/[[...params]]`)
- A report is generated per document or project from **report templates** filled with the review answers.
- Report view with **Comments** and **Defined Terms** side panels, and PDF/download.

### 3.11 Tasks (`/tasks`, not linked in the nav)
- Overview statistics, Project Tasks table (5/page).
- Create task: Title, Description, Due date, Related documents, Key issues, Priority, Status, Assign to, Notes.

### 3.12 Project Settings
- **Team:** invite a member (must already be in the org; the tip explains this), role, status, row menu (change role, remove).
- **Access Levels:** Sell-Side / Buy-Side tabs. Each role is set to View / Edit / Full Access. Capabilities are: view assigned/shared docs; view all docs & folders; download/upload/delete; create/rename folders & import index; manage data-room access & view activity log; change access levels & add/remove users.
- Project roles: Owner, Manager Sell-side, Manager Buy-side, Reviewer Sell-side, Reviewer Buy-side, Client Sell-side, Client Buy-side, Client Other, Vendor.
- Entities (`CreateEntity`/`GetEntities`), Defined Terms, and Scope of Work routes exist but render empty.

### 3.13 Organisation settings
- **Members:** seat usage (e.g. 2 of 10), owner/member counts, "Clients are invited free". Invite user (Name, Email, Role), change role, remove, resend invitation.
- **Vendor Management:** add a vendor via form (Company name*, ABN, Registered address, Contact person, Email*, Goods & services, Business category, Risk level) or **upload a vendor list**; export; edit; delete.
- **Billing:** subscription status, plans, Stripe checkout, add seat.
- **Organisation details** (avatar, display name): shown as read-only "under development".

### 3.14 Knowledge Management (`/knowledge-management`)
- **Document Sets:** reusable sets of documents (name, description, owners, review date) that attach to or detach from projects without re-uploading.
- **RFI Templates / Questionnaire Sets:** name, description, owners, review date; upload questionnaires; attach to a project; download the RFI list template.
- **Report Templates** (layout page).

### 3.15 Template engine (`/templates`, `/templates/v2/[slug]`)
- **60 system templates** (read-only "Built-in"), for example review summaries per contract type, SAQs (Modern Slavery, STRT, Sustainable Supply Chain), RFI lists, legal DD checklist, and document generation (Shareholders' Agreement, SaaS, Confidentiality Deed).
- Custom templates: create, clone, edit, delete, "make system" (platform admin), assign to document types and **report chapters** (15 chapters, e.g. Corporate), and assign to a project.
- **v2 page builder:** pages → elements (CONTAINER, TEXT with rich HTML, TABLE bound to a COLLECTION data source, IMAGE, GIF), each with size, offset, alignment, orientation, order, conditional **rules**, and inline **reference tokens** bound to question answers. Preview/viewer renders "None identified" for empty answers. Theme support.

### 3.16 Question Bank (`/qbank`)
- **2,302 system questions**, by scope: Document review 1,866; Project details 385; Defined term 51.
- 13 answer types: Yes/No, Short text, Long text, Number, Currency, Date, Address, Single choice, Multiple choice, Entity, Document, File, Collection (repeating group).
- Question: text, guidance description, choices (with descriptions and an "other" option), collections, creator, scope. Create, edit, clone, delete, make system.

### 3.17 Key Issue templates (`/key-issues`)
- **86 system key issues** (72 Low, 14 Medium): title, content, recommendation title (e.g. For noting, RFI, Completion deliverable, Condition precedent), recommendation text, risk rating, document types, **suggestion conditions**. Create, edit, make system.

### 3.18 Supply chains (`/supply-chains`)
- Supplier list and per-supplier page (`/supply-chains/[vendorId]`) with associated projects and outstanding questionnaires.

### 3.19 Plans & gating
- Trial: 30 days, `hasAccessToAllFeatures=false`. Creating templates, questions and key issues opens a "Pick a plan" paywall.

### 3.20 Admin panel (internal, Go)
- Log viewer, alert subscriptions with email alerts, admin management, magic-link sign-in.

### Reference data that must be migrated
| Library | Count |
|---|---|
| System questions | 2,302 |
| System report/review templates (v2 pages) | 60 |
| System key-issue rules | 86 |
| Document types | 55 |
| Report chapters | 15 |

---

## 4. Defects

### 4.1 Found in this walkthrough (new)
| # | Area | Issue |
|---|---|---|
| N1 | Billing | `/org/settings/billing` calls `Organizations.GetSubscription` and gets **HTTP 500**. The UI hides it behind "No Subscription". |
| N2 | Paywall | "Pick a plan" dialog is **empty** (`Subscriptions.GetPlans` returns `[]`) and Continue is disabled, so trial users cannot upgrade from the app. |
| N3 | Project dashboard | "Review or download a report" and "Review the project Risk Register" link to `/project/...` (singular), which **404s** (QA noted two broken links; these are the two). |
| N4 | Navigation | Tasks, Templates, Question bank, Key-issue library, Knowledge management, Supply chains and Notification settings exist but have **no nav entry**. The user menu has no profile/settings link. |
| N5 | Project settings | Entities, Defined Terms and Scope of Work routes render a blank page. |
| N6 | Onboarding | `/projects/[id]/onboard/details` shows "Project not found!" for a valid project. |
| N7 | Risk Register | Table has a "Type of Insurance" column, but the Add Risk form has no field for it. |
| N8 | Page titles | The org key-issue library is titled "Risk Register \| Due"; several pages have an empty or path-only `<title>`. |
| N9 | Org settings | Organisation details are read-only ("feature under development"). |
| N10 | Load | Hard refresh shows a bare "Loading user data..." screen for 2–4 s before any layout. |
| N11 | Create Project | Clicking a type card creates a project at once with a placeholder name; there is no form or undo. |
| N12 | Performance | Every project page re-fetches the full 1 MB question bank and all key issues (`Questions.GetQuestions`, `KeyIssues.GetKeyIssues`) with no paging. |

### 4.2 From the QA Findings doc (RFI-heavy, 9 critical / 17 major / 18 minor)
- **Critical:**
  - C1: changing priority resets status.
  - C2: export returns 403.
  - C3: whitespace-only RFIs can be created.
  - C4: Excel upload imports blank rows.
  - C5: Excel upload ignores priority and category.
  - C6: assessment criteria disappear.
  - C7: wrong assignees shown in the detail panel.
  - C8: answers are auto-approved and stay approved after edits.
  - C9: upload Submit button is off-screen.
- **Major:**
  - M1: create form keeps old data.
  - M2: selection sticks to new rows.
  - M3: RFI numbers are reused.
  - M4: delete confirmation omits the RFI text.
  - M5: Approve is allowed on unanswered RFIs and on comments.
  - M6: reminder has no confirmation.
  - M7: sort by # does nothing.
  - M8: clicking the request text doesn't open the RFI.
  - M9: bad upload files are not explained.
  - M10: template import dead end.
  - M11: export fields have no source.
  - M12: filter menu closes on every pick.
  - M13: search ignores answers.
  - O1: first click after a dialog closes is ignored.
  - O2: Data Room search clear doesn't reset results.
  - O3: empty risks can be saved, and loss fields accept text.
  - O4: risk statuses disagree between table and dropdown.
- **Minor:**
  - O5: two columns headed "Actions"; references run 0, 3.
  - O6: dead tooltips.
  - O7: raw column names (ChildCount, OcrJobStatus) and column choices are not saved.
  - O8: no viewer loading state.
  - O9: wrong auto-classification.
  - O10: unstyled 404.
  - O11: no "no projects found" state.
  - O12: icon buttons have no accessible names.
  - Wording, casing, toast and pagination inconsistencies.

### 4.3 Security / architecture (from the platform doc)
- Org/user id taken from the request body, which allows access across orgs. `/assign-templates-to-project` has no auth. Removed members keep project access. RFI answers leak between vendors. Pre-registration account takeover on invite.
- No auth rate limit. Stripe price and seat count come from the client, the webhook has no idempotency, and cancellation does not downgrade. Internal errors are shown to clients.
- Unsanitised report HTML allows stored XSS. Next.js has known CVEs. No security headers, and `returnUrl` is not validated.
- Admin panel: magic link only, no 2FA, no session revoke, no audit trail.
- TLS 1.0/1.1 still accepted, and the DB URL is in plain env.
- Functional: Tasks never show, RFI answer save fails silently, raw role codes are displayed.
