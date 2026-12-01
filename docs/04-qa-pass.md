# QA pass against the known defects

Every defect listed in `01-feature-inventory.md` §4, checked against the rebuild on 26 Nov 2026.

How each item was checked:

- **Test:** an automated test pins the fix. It is named, and `pytest` runs it.
- **Browser:** checked by hand in the running app, in the phase named.
- **Design:** the rebuild has no way to produce the defect, for the reason given.
- **Open:** not fixed. The reason is given.

Totals: 85 items. 83 are fixed. 2 are open by decision (N6, O9). Updated 30 Nov 2026 after the parity pass (`05-parity.md`).

## 4.1 Found in the walkthrough

| # | Defect | Status | Evidence |
|---|---|---|---|
| N1 | Billing page answers 500 | Fixed | Test `test_billing::test_page_never_errors_and_lists_plans`. Browser (phase 6). |
| N2 | "Pick a plan" is empty | Fixed | The plans list comes from the server and is never empty. Same test. The "Pick a plan" prompt opens on the same trial limits as legacy, enforced by the server (`test_reports::test_trial_must_pick_a_plan_to_download`, `test_library_edit`). Browser checked. |
| N3 | Two dashboard links go to `/project/…` and 404 | Fixed | Design: the app has no `/project/` routes, and a code search finds no such link. |
| N4 | Tasks, templates, question bank, key issues, knowledge, suppliers and notification settings have no nav entry | Fixed | Browser: the sidebar has Tasks, Knowledge and Library (question bank, templates, key issues). Organization has Vendors. The user menu links to Account and Notifications. |
| N5 | Entities, Defined terms and Scope of work pages are blank | Fixed | Legacy hid these behind an organization feature flag, which is why they looked blank. Defined terms are answered in Project details. Entities are on project Settings, with a picker in reviews and names in reports (`test_entities`). Scope of work (assigning review templates) is on project Settings → Review templates. |
| N6 | `/projects/[id]/onboard/details` says "Project not found" | Open (by design) | That legacy route has no counterpart; new projects are set up in the create dialog and on the project's Settings page. |
| N7 | Risk register shows "Type of insurance" but the form can't set it | Fixed | Browser (phase 3): the risk sheet edits insurance types. The legacy `type_of_insurance` field is migrated (`test_legacy_migration`). |
| N8 | Wrong or empty page titles | Fixed | Browser (phase 7): every page sets "Section · Project · Due" (`lib/use-title.ts`). 404 says "Page not found". |
| N9 | Organization details are read-only | Fixed | Owners and admins rename the organization and upload its logo in Settings → Organization (`test_images`). Browser checked. |
| N10 | Bare "Loading user data…" for 2–4 s | Fixed | Design: the app shell draws a skeleton of the layout while the session loads. |
| N11 | A type card creates a project at once, with no form or undo | Fixed | Browser (phase 1): a create dialog asks for name, kind and transaction type. |
| N12 | Every project page fetches the whole 1 MB question bank | Fixed | Design: the review screen fetches only the checklist for the open document, and the library pages are paged and searched on the server. |

## 4.2 QA findings document

| # | Defect | Status | Evidence |
|---|---|---|---|
| C1 | Changing priority resets status | Fixed | Test `test_rfi::test_priority_change_keeps_approval` |
| C2 | Export answers 403 | Fixed | Test `test_rfi::test_export_works_for_viewers` |
| C3 | Whitespace-only requests are saved | Fixed | Test `test_rfi::test_blank_request_refused`. The same rule covers tasks (`test_tasks::test_numbers_title_and_archive`). |
| C4 | Excel import keeps blank rows | Fixed | Test `test_rfi::test_import_maps_priority_category_and_skips_blank` |
| C5 | Excel import ignores priority and category | Fixed | Same test |
| C6 | Assessment criteria disappear | Fixed | Test `test_rfi::test_priority_change_keeps_approval` (asserts the criteria) |
| C7 | The detail panel shows the wrong assignees | Fixed | Design: the panel reads the request's own assignees from its detail response; nothing is cached across requests. Browser (phase 4). |
| C8 | Answers are auto-approved and stay approved after edits | Fixed | Test `test_rfi::test_answers_not_auto_approved_and_locked_once_approved` |
| C9 | The upload Submit button is off-screen | Fixed | Browser (phase 4): the import dialog's footer stays visible and the body scrolls. |
| M1 | The create form keeps old data | Fixed | Design: the dialogs reset when they open (new request, new task). |
| M2 | Selection sticks to new rows | Fixed | Selection is by request number and cleared after delete (`requests/page.tsx`). Browser (phase 4). |
| M3 | Request numbers are reused | Fixed | Test `test_rfi::test_numbers_never_reused`. Tasks (`test_tasks`) and risks (`test_review::test_references_never_reused`) follow the same rule. |
| M4 | The delete confirmation omits the request text | Fixed | The confirmation quotes the request (`ticket.tsx`). |
| M5 | Approve works on unanswered requests and on comments | Fixed | Tests `test_rfi::test_comments_cannot_be_approved` and `test_status_cannot_be_set_to_approved_directly` |
| M6 | Reminders send without confirmation | Fixed | Bulk and single reminders ask first, and the server caps them at one per person per day (`test_rfi::test_assignment_email_and_reminder_throttle`). |
| M7 | Sort by # does nothing | Fixed | Ordering is done on the server (`order=number\|-number\|updated`). Browser (phase 4). |
| M8 | Clicking the request text doesn't open it | Fixed | The whole row opens the request. Browser (phase 4). |
| M9 | Bad upload files aren't explained | Fixed | Every import error names the row and field (`invalid_import`, `sheet_*` codes). Tested in `test_rfi` and `test_knowledge`. |
| M10 | Template import is a dead end | Fixed | "From template" raises a template's questions as requests (`test_rfi::test_from_template_and_vendor_dashboard`). |
| M11 | Export fields have no source | Fixed | Every exported column is a named request field with a readable heading, and the server refuses unknown fields (`?fields=`). Report exports have "Customize export" for entity details, as in legacy. |
| M12 | The filter menu closes on every pick | Fixed | Multi-pick menus stay open (`closeOnClick={false}`). |
| M13 | Search ignores answers | Fixed | Test `test_rfi::test_search_covers_answers` |
| O1 | The first click after a dialog closes is ignored | Fixed | Design: Base UI dialogs return focus without swallowing the next pointer event. Browser in every phase. |
| O2 | Clearing the data room search doesn't reset results | Fixed | The search field's clear button empties the query, and the listing returns. Browser (phase 2). |
| O3 | Empty risks can be saved, and loss fields accept text | Fixed | Test `test_review::test_risk_validation` |
| O4 | Risk statuses differ between the table and the dropdown | Fixed | One `RiskStatus` list is used for both. Legacy's five statuses map onto it in the migration. |
| O5 | Two "Actions" columns; references run 0, 3 | Fixed | References start at 1 and are never reused (`test_references_never_reused`). |
| O6 | Dead tooltips | Fixed | Design: the tooltips are attached to labelled controls. |
| O7 | Raw column names (ChildCount, OcrJobStatus); column choices not saved | Fixed | Data room columns use labels. Browser (phase 2). |
| O8 | The viewer has no loading state | Fixed | The PDF viewer shows a skeleton and progress. Browser (phase 2). |
| O9 | Wrong auto-classification | Open (by decision) | No automatic document classification: types are set by people or from the index import. It returns with the AI work. |
| O10 | Unstyled 404 | Fixed | `app/not-found.tsx`. Browser (phase 7). |
| O11 | No "no projects found" state | Fixed | Empty states for no projects, no matches and nothing archived (`projects/page.tsx`). |
| O12 | Icon buttons have no accessible names | Fixed | Code check (phase 7): every icon-only button has an `aria-label` or screen-reader text. |
| — | Wording, casing, toast and pagination inconsistencies | Fixed | One voice for copy, sentence case and Sonner toasts throughout. Pagination is shared (`components/data-table`). |

## 4.3 Security and architecture

| Defect | Status | Evidence |
|---|---|---|
| Org and user ids read from the request body (cross-org access) | Fixed | `test_tenancy::test_projects_are_invisible_across_organizations`, `test_forged_active_org_falls_back_to_real_membership` and `test_switching_to_foreign_org_is_404`. Each app has an `test_other_org…` case. |
| `/assign-templates-to-project` has no auth | Fixed | `test_qa_regressions::test_assigning_templates_needs_project_management` (401 with no session, 403 for a member, 404 for another org) |
| Removed members keep project access | Fixed | `test_tenancy::test_removed_member_loses_project_access` |
| Request answers leak between vendors | Fixed | `test_rfi::test_visibility` and `test_private_notes_hidden_from_externals`. In the data room: `test_dataroom::test_externals_kept_apart`. |
| Account takeover by pre-registering an invited email | Fixed | `test_auth::test_unverified_squatter_cannot_keep_password` and `test_tenancy::test_invitation_only_for_its_email` |
| No rate limit on sign-in | Fixed | `test_qa_regressions::test_sign_in_is_rate_limited`. A second limit sits in the AWS WAF (100 requests per 5 minutes per address on `/api/v1/auth/`). |
| Stripe price and seats come from the client | Fixed | `test_billing::test_checkout_is_priced_on_the_server` |
| Stripe webhook not idempotent; cancellation doesn't downgrade | Fixed | `test_billing::test_webhook_signature_idempotency_order_and_downgrade` |
| Internal errors shown to clients | Fixed | `test_qa_regressions::test_internal_errors_never_reach_the_client` |
| Stored XSS through report HTML | Fixed | `test_reports::test_section_escapes_answers_and_sanitizes_template` |
| Next.js with known CVEs | Fixed | Next 16.4.6, React 19.3.1. CI builds on every push. |
| No security headers | Fixed | API: `test_qa_regressions::test_security_headers_are_sent`. Web: checked on the production image (phase 7). Production adds HSTS with preload. |
| `returnUrl` not validated | Fixed | `lib/safe-return-path.ts` accepts only same-origin paths (it is documented in that file; there is no frontend test runner yet). |
| Admin login has no rate limit (raised by the previous developer) | Fixed | Ten tries per 15 minutes per address and per account name (`test_security::test_admin_sign_in_is_rate_limited`). |
| A removed member rejoining gets their old project teams back (raised by the previous developer) | Fixed | Removal deletes team seats, and the migrator skips legacy project roles of people who already left (`test_legacy_migration`). |
| Data room slow on large rooms | Fixed | Measured with production settings (gunicorn, debug off) on a laptop, 10,000 files, 5 bidder teams, 500 requests: data room pages and search about 45–50 ms, request pages 50–80 ms, other pages 4–18 ms, home dashboard about 270 ms; bidders kept apart (`test_dataroom_scale` and the same checks over HTTP). Not yet compared with the live app on the same data in a production-like environment. |
| Admin: magic link only, no 2FA, no session revoke, no audit trail | Fixed | `test_security::test_admin_needs_an_authenticator_code`, `test_sessions_list_and_sign_out_elsewhere` and `test_audit_trail_is_append_only`. The admin can also be reached only from allowed networks (`test_admin_is_hidden_outside_allowed_networks`, plus a load balancer rule). |
| A forged `X-Forwarded-For` could pass the admin allow-list | Fixed (found in this pass) | `test_security::test_forwarded_address_can_not_be_forged`. Only the load balancer's hop is trusted. |
| TLS 1.0 and 1.1 accepted | Fixed | The load balancer uses `ELBSecurityPolicy-TLS13-1-2-2021-06` (`infra/terraform/alb.tf`). |
| Database URL in plain environment | Fixed | RDS manages the password in Secrets Manager. Tasks receive it as secrets (`ecs.tf`). |
| `.env` baked into the image | Fixed | `.dockerignore` excludes it; configuration comes from the task. |
| Long-lived AWS keys | Fixed | Task roles, SES through the role, and GitHub OIDC for deploys (`iam.tf`). |
| Unpinned CI actions | Fixed | Every action is pinned to a commit SHA (`.github/workflows`). |
| Tasks never show | Fixed | `test_tasks`. Browser (phase 6). |
| Request answer save fails silently | Fixed | Errors return `{code, message}`, and the composer shows them. Browser (phase 4). |
| Raw role codes shown | Fixed | Roles display through `ROLE_LABEL`, and teams have names. |
