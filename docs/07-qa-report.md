# End-to-end QA report

Run on 1 December 2026. Everything was tested from every side of a deal: the seller's owner and teammate, two competing bidders, a vendor, a stranger from another organization, and a signed-out visitor.

## How it was tested

- **What was tested:** the Render image (`Dockerfile`), run on this computer against a fresh database, set up the same way as the free Render deployment. Emails go to the log, file storage behaves like Backblaze (no create-only uploads), and background jobs run inline.
- **How:** `qa/e2e.py` drives the API the way the browser does. Each person has their own session and address. It follows real email links from the log for sign-up, verification, password reset and invitations, and it puts real bytes in object storage.
- **Screens:** the key screens were then checked in a browser for each role, on desktop (1024 and 1280 px) and phone (375 px) widths.
- **Live site:** <https://due-wdaw.onrender.com> was checked as the seller: upload, view, download, Word preview, zip, requests, report download, every page, and emails.

To run the suite again (it needs the docker compose stack running):

```bash
sh qa/run-local.sh
```

## Result

**177 of 177 end-to-end checks pass.** The 148 backend tests also pass.

| Area | Checks | What is covered |
|---|---|---|
| Sign-in | 15 | Sign-in, wrong password, signed-out access; sign-up with an emailed verification link; creating an organization; password reset by email, a link used twice |
| Organization | 9 | Members and roles; inviting a buyer by email, then sign-up and accept; a buyer can't invite; a member can't hand out admin; someone else can't accept another person's invitation |
| Project and teams | 11 | Adding a second bidder team; buyers can't create teams, widen their own access, or change settings; a stranger gets 404 |
| Data room | 37 | Folders and uploads; sharing per bidder (view, or view and download); "View everything" against "Only what's shared"; each bidder sees only their own folders, including by direct link, search and zip; view-only can't download; buyers can't upload, delete, rename or change access; activity log; delete and restore; index export |
| Requests | 18 | Each bidder raises requests that the other can't see, open or edit; the seller answers; private notes stay hidden from buyers; approval; Excel export; assignment notifications and email |
| Review and risks | 14 | A buyer's review list shows only their own files, and they can't answer; risk register and its export; report as PDF and Word; parties to the deal; buyers blocked from all of these |
| Tasks | 5 | Assigning, "My tasks", comments, notification; buyers can't see tasks |
| Vendor questionnaire | 15 | The owner writes a questionnaire and sends it to a vendor; the vendor is invited by email, signs up, accepts, answers and submits; the owner sees the submission; the vendor sees nothing else |
| Confidentiality | 14 | Buyer A learns nothing about Buyer B or the vendor from any list: members, teams, people, project cards, dashboard, notifications, requests, tasks, metrics |
| Two-step sign-in | 14 | Authenticator setup (secret and QR code); a wrong setup code is refused; password alone then asks for the code and gives no access; wrong and right codes; a recovery code when the phone is lost, single use only; re-confirming with the password before turning it off |
| Edge cases | 21 | Emoji, non-Latin text and HTML in names; a 200-character name; blank names; slashes; 5,000-character requests; a 25 MB upload; a negative size; duplicate invitations; a second accept; broken links; unknown ids; malformed JSON; access removed takes effect at once; archived projects are read-only; 12 wrong passwords are slowed down (429) without locking out the real user from another address |
| Security | 4 | Security settings; a buyer can't change roles; requests from another website are refused (CSRF); sign-out ends the session |

## Live testing on Render (2 December 2026)

Each side was also tested on <https://due-wdaw.onrender.com>, signed in as each person, with the Project Harbour demo deal:

| Side | Account | Checks | Result |
|---|---|---|---|
| Seller owner | Ali Raja (`demo@due.localhost`) | Upload, view and download through Backblaze; Word preview; zip; report as PDF and Word; every page; emails in the log; sends a supplier questionnaire; sees the submission | Pass |
| Seller's team | Priya Nair | Sees both bidders' requests; answers one with a private internal note; activity log shows both bidders; finishes a review; adds and removes a risk; moves a task; report; upload, delete and restore | Pass |
| Bidder | Emma Clarke (Northbridge) | Only her folders; view-only folder can't be downloaded; watermark with her email; only Northbridge's requests; private notes hidden; blocked from seller areas; can't upload, delete, change access or settings; raises a request | Pass |
| Bidder's teammate | Daniel Okafor (Northbridge) | Sees Emma's request and the seller's answer; private note hidden; Harbour Point invisible | Pass after fix 6 |
| Competing bidder | Liam Chen (Harbour Point) | Only his folders; contracts view-only; none of Northbridge's requests, even by direct link; no mention of Northbridge anywhere | Pass |
| Vendor | Grace Mitchell (Pacific Pallets Co) | Invitation, sign-up, email confirmation, accept; sees only her project; answers 6 questions; submits; can't see bidders, vendors or knowledge; seller is emailed and notified | Pass after fix 7 |

Live testing also turned up the demo description naming both bidders, which every project member can see. That was demo text only; it is fixed in the seed and on the live site.

## Problems found and fixed

| # | Problem | Severity | Fix |
|---|---|---|---|
| 1 | **A bidder could see the other bidders and vendors.** Organization → Members listed every member's name and email to clients and vendors. The original app does the same (`GetOrganizationUsers` only checks membership). | High (deal confidentiality) | Clients and vendors now see the organization's own people and themselves. Owners, admins and members still see everyone. Test: `test_clients_and_vendors_dont_see_each_other_in_members` |
| 2 | **A bidder could see the other bidders' teams.** Project → Teams listed every team's name and members. | High | Clients and vendors see only their own teams. Test: `test_bidders_see_only_their_own_project_teams` |
| 3 | **Other bidders appeared in project people lists:** project cards, the project overview, "recent projects", and the data room's people list. | High | One rule, `people_visible_to` in `apps/projects/access.py`, applied to all of them; it is the same rule the data room already used. Test: `test_bidders_dont_see_each_other_in_project_people` |
| 4 | Report downloads asked for a paid plan on the free demo, which has no Stripe, so they could never work. | Medium (demo only) | `ENFORCE_PAID_FEATURES=false` on the free blueprint. The real deployment still asks for a plan. |
| 6 | **A bidder's colleagues couldn't see the requests it raised**, though the request form says "Only your team and assignees". Two people at the same bidder would ask the same question twice. | Medium | Requests are also shown to the creator's teammates; other bidders still can't see them. Found in live testing as Daniel. Test: `test_a_bidders_teammates_see_its_requests_but_other_bidders_dont` |
| 7 | **An invited supplier never saw their invitation.** After signing up and confirming their email, they were sent to "Set up your organization" to start a trial of their own, with no sign of the questionnaire waiting for them. | High (vendor flow) | Anyone with no organization yet and an open invitation is taken straight to it. Declining it leads to set-up, with no loop. Found in live testing as the vendor. |
| 5 | Between 1024 and 1280 px wide, the data room's Name column was squeezed to one character. | Medium (layout) | The Document type column now appears from 1280 px. |

Each of the fixes for 1–3 has a test that was seen to fail before the fix and to pass after it.

## Noted, not changed

- **The M&A project's starter "Buy-side" team is set to "View everything".** That suits a deal with one buyer. With several bidders, the seller sets each bidder team to "Only what's shared with them", one of the original app's own presets. The suite tests both settings.
- **A new request notifies only the people assigned to it**, not every manager. The original app (`CreateRFI`) works the same way.
- **Clients can browse the Library**, Due's built-in questions plus the organization's own. They can't change anything. The original app allowed this too. Restricting it is a product decision for the customer.
- **Not covered:** Google sign-in and Stripe checkout (no keys yet; they need the customer's Google client ID and Stripe account), passkeys (these need a real device or security key; the backend tests cover the code logic). Authenticator codes are covered by the suite, and load beyond the earlier measurements in `03-rebuild-roadmap.md`.
