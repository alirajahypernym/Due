# Feature parity with the legacy platform (v0.0.28)

Checked on 30 Nov 2026. The list starts from what the legacy web app actually calls: every `method: "Service.Method"` in `legacy/DueWebApp-prod/src` (170 calls), plus its pages and the REST sign-in routes. Each one is mapped to where it lives in the rebuild.

Status:

- **Same**: works the way it did in legacy.
- **Better**: works, with a fix or improvement, which is named.
- **Admin**: an operator or staff tool. It is in the Django admin or a `manage.py` command instead of the app.
- **Out of scope**: the AI features. These are not part of this rebuild, by decision.

Totals:

- 170 web-app calls: 160 are matched, 4 are operator tools, and 6 are AI.
- 3 REST sign-in routes, all matched.
- 47 pages, all matched or merged into another page.

## Accounts, sign-in, organizations

| Legacy | Rebuild | Status |
|---|---|---|
| `POST /sign-in`, `/sign-up`, verify email, recover account | `/api/v1/auth/*`; Login, Sign up, Check email, Reset password | Better: sign-in is rate limited, invited accounts can't be taken over, and there is optional two-step sign-in and passkeys |
| `POST /sign-in-with-google`, `/sign-up-with-google` | `POST /auth/google` ("Sign in/up with Google" on both pages) | Better: an existing verified account is linked on first use, and 2FA is still asked for. It needs `GOOGLE_CLIENT_ID` (the same one legacy used). |
| Account.Get/SetNotificationSettings | Account → Notifications | Same |
| Organizations.CreateOrganization, GetActiveOrganization, GetOrganization | Onboarding; organization switcher | Same |
| Organizations.GetOrganizationUsers, InviteUser, BulkInviteUsers, ResendUserInvitation, RemoveUserFromOrganization, SetUserRole | Organization → Members (invite one or several people, resend, revoke, change role, remove) | Better: someone removed loses project access, and seats are checked for the whole list |
| Organizations.GetSubscription; Subscriptions.GetPlans, GetCheckoutSession, AddSeatToSubscription, RemoveSeatsFromSubscription | Organization → Billing | Better: the server sets the price; webhooks are idempotent, and cancelling downgrades the plan |
| Organization details (read-only in legacy), logo | Organization → Organization: name and logo upload | Better |
| Trial "Pick a plan" (report download, new library key issue); banner in the last 5 days | Same two actions return `plan_required`, which opens "Pick a plan"; the banner shows in the last 5 days | Better: the server enforces it, where legacy only hid the buttons |

## Projects

| Legacy | Rebuild | Status |
|---|---|---|
| Projects.CreateProject (Blank, M&A, Document sharing) | New project dialog | Better: nothing is created until you confirm |
| Projects.CreateCustomQuestionnaireProject / CreateTenderProject ("Send a questionnaire") | New project → Send questionnaires → vendors, questionnaire sets, templates, document sets, due date | Better: each vendor sees only its own requests, and vendors who aren't in Due yet are invited |
| Projects.CreateAnswerQuestionnaireProject ("Answer questions") | New project → Answer questions → upload the request list, questionnaires, document sets, people, description | Same |
| Projects.CreateSelfAssessmentProject | New project → Self assessment → assessment type, applicable laws, document sets, people | Same (as in legacy, only the Australian Modern Slavery Act is switched on) |
| Projects.GetProjects, GetProject, GetProjectDetails, EditProject, RenameProject, DeleteProject, SetProjectReviewDate | Projects list; project Settings (name, type, dates, review date, cover image, archive, delete) | Better: there's archive/restore, and the review date shows among upcoming deadlines |
| Projects.CoverImageUploadUrl | Project Settings → Cover image (shown on the project list) | Same |
| Projects.GetProjectRoles, GetProjectUsers(Paginated), AddUserToProject, BulkAddUserToProject, RemoveUserFromProject, SetUserRoleInProject, UpdateProjectRole, GetUserRoleInProject, SendProjectInvitation, SendBulkProjectInvitations | Teams page (teams with permission switches, members, invite) | Better: teams replace fixed roles, and per-person access becomes one-person teams on migration |
| Projects.GetProjectMetrics, GetAlerts/MarkAlertAsSeen (upload alerts) | Project overview; notifications (bell, live updates, email) | Better: alerts come as notifications with your own settings |
| Projects.GetDefinedTerms, GetFormValues, SetFormValue | Report → Project details; document review | Same |
| Projects.GetEntities, CreateEntity, EditEntity; entity answers in reviews | Project Settings → Entities; entity picker in reviews (add one inline); names in reports | Better: legacy hid this page from most organizations behind a feature flag |
| "Customize export" (entity details in exports) | Report → Download → Customize export… | Same |
| Projects.AssignTemplates (Scope of work page) | Project Settings → Review templates | Same |
| Projects.MigrateProject (no screen in legacy) | `manage.py copy_project --project=… --to-org=… --as=…` | Admin |

## Data room and review

| Legacy | Rebuild | Status |
|---|---|---|
| Documents.GetDataRoomItems, GetDocument, CreateDirectory, EditDirectory, DeleteDirectory, CreateDocument, EditDocument, DeleteDocuments, PreSignUploadUrl, PrepareDirectoryStructure, Search | Data room (folders, uploads incl. folder trees, rename, move, delete with restore, search) | Better: files are never overwritten; with 10,000 files a listing answers in about 50 ms (measured locally, not yet against the live app) |
| Documents.CreateFromIndex, DownloadDataRoomIndex | Data room → Import index / Export index | Same |
| Documents.DownloadDocuments | Download as zip (built in the background) | Same |
| Documents.GetDocumentTypes, SetDocumentsType | Document type on files, and on all files of a folder | Same |
| Documents.AssignDocuments, AssignDirToUsers | "Assign for review" on files, and "Assign its files for review" on folders | Same |
| DataRoomPermissions.GetItemPermissions, GrantPermission, RevokePermission | Access dialog on any item (team entries) | Better: bidders never see each other's files (tested with 5 bidders) |
| ActivityTracking.ListDataRoomActivityEntries, DownloadDataRoomActivityLog; Documents.RecordDocumentViewDuration | Data room → Activity (and export) | Same |
| Viewer: PDF, images, spreadsheets; Word and PowerPoint | Viewer; Word and PowerPoint open as a PDF rendering (LibreOffice, made on first view) | Same |
| Documents.GetDocumentForReview, CompleteDocumentReview | Review | Same |
| KnowledgeManagement.* (22 calls: document and questionnaire sets, versions, uploads, attach, detach, downloads) | Knowledge | Better: attaching the same version twice asks first |

## Requests (RFIs) and vendors

| Legacy | Rebuild | Status |
|---|---|---|
| RFI.GetProjectRFIs, GetRFIDetails, CreateRFI, UpdateRFI, PatchUpdateRFI, UpdateRFIDescription, UpdateRFIStatus, DeleteRFI(s), BulkUpdateRfis, BulkAssignUsersToRfis, ApproveRfis, AttachDocumentsToRfi | Requests | Better: fixes C1–C9 and M1–M13 from QA |
| RFI.AddResponse, UpdateRFIResponse, DeleteResponse, SetResponseVisibility, SetRfiResponseWeight | Request detail (answers, private notes, assessment) | Better: answers aren't approved automatically |
| RFI.SendReminder, SendQuestionnaireReminder | Remind (single and bulk) | Better: it asks first and sends at most one a day per person |
| RFI.BulkCreateRfis, IndexUploadUrl, ParseIndexFile, DownloadProjectRFIs, BulkCreateFromReportTemplate | Import from Excel, Export, From template | Better: blank rows are skipped, and priority and category are imported |
| RFI.SubmitQuestionnaire, GetQuestionnaireStatusForUser | Requests page: questionnaire cards with progress; "Submit responses" for vendors; who submitted for managers | Same (managers and the vendor get emails) |
| RFI.GetVendorRfiAnalysis; Vendors.GetVendorAssociations | Requests → Analysis, Supplier dashboard | Same |
| Vendors.GetVendors, CreateVendor, BulkCreateVendors, UpdateVendor, DeleteVendor, GetVendorOutstandingQuestionnaires | Organization → Vendors; vendor page (details, edit, projects, outstanding requests) | Same |
| Vendors.GetSuppliersByVendor, CreateSupplier, BulkCreateSuppliers, UpdateSupplier, DeleteSupplier; Supply chains pages | Vendor page → Supply chain (tiers, certificates, CSV/XLSX import, send questionnaire) | Better: there are no loops, removing a supplier keeps the ones below it, and suppliers stay out of the vendor list |

## Library, reports, tasks, risks

| Legacy | Rebuild | Status |
|---|---|---|
| Questions.GetQuestions, CreateQuestion, EditQuestion, CloneQuestion, DeleteQuestion | Library → Question bank (new, edit, duplicate or copy from Due's library, delete) | Better: editing keeps the options' answers |
| KeyIssues.GetKeyIssues, CreateKeyIssue, EditKeyIssue | Library → Key issues (new, edit, duplicate, delete, "suggest when" conditions) | Same |
| Templates.GetTemplates, GetTemplate, CreateTemplate, EditTemplate, CloneTemplate, DeleteTemplate, GetTemplateDocumentTypes, GetReportChapters | Library → Templates and the template builder | Same |
| Questions/KeyIssues/Templates.MakeSystem* | Django admin (the `system` flag) | Admin |
| Projects.GetReports; Reports.AddComment, GetComments | Report (sections, comments, PDF and Word export) | Better: no stored XSS |
| Projects.GetProjectKeyIssues, GetProjectKeyIssue, CreateKeyIssue, EditKeyIssue, DeleteProjectKeyIssue, AssignKeyIssueToProject, AddKeyIssueComment, GetKeyIssueComments, GetRejectedKeyIssues | Risk register (suggestions, accept, dismiss, comments) | Better: validation, references never reused, insurance types |
| Tasks.*, todo tasks | Tasks (board, project tasks, comments, approve) | Better: the two legacy task lists are now one |

## Not carried over, by decision

| Legacy | Why |
|---|---|
| AI.AutoAnswer, AI.RFIAutoAnswer, AI.RFIAutoAnalysis, RFI.GetAutoAnswerJobStatus, RFI.UpdateAutoAnswerJobStatus, Projects.CreateKnowledgeBase | The AI features are out of scope for this rebuild. Projects keep their "AI assistant" switch so it can return. |
| Automatic document classification (QA O9) | It is part of the AI work. Document types are set by people, or from an index import. |
| `/projects/[id]/onboard/details` (QA N6) | It is set-up after creation. Here, set-up happens in the New project dialog and on Settings. |

## How it was checked

- 142 automated backend tests cover the matched items (`backend/tests`). There is one file per area; the newest are `test_suppliers`, `test_entities`, `test_guided`, `test_google`, `test_library_edit`, `test_office_preview`, `test_images`, `test_copy_project` and `test_dataroom_scale`.
- The new screens were opened in the running app: supply chain, entities, guided set-up, "Pick a plan", logo, and questionnaire submission.
- The migrator brings every legacy table behind these features across with ids kept (`test_legacy_migration`). That includes the newly added supply chains, entities, questionnaire submissions, applicable laws and review dates.
