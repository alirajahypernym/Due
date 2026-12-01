"""End-to-end QA of Due against a running build (the Render image, run locally).

Every person gets their own session, as in their own browser. Emails are read from
the container log, exactly as the free Render set-up delivers them.
Usage: python e2e.py <base_url> <container> <demo_password>
"""

import re
import subprocess
import sys
import time
import uuid

import requests

BASE, CONTAINER, DEMO_PW = sys.argv[1], sys.argv[2], sys.argv[3]
API = BASE + "/api/v1"
RUN = uuid.uuid4().hex[:6]
RESULTS = []


def check(area, name, ok, detail=""):
    RESULTS.append((area, name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + f"[{area}] {name}" + (f"  -- {detail}" if detail and not ok else ""), flush=True)
    return ok


def log_text():
    return subprocess.run(["docker", "logs", CONTAINER], capture_output=True, text=True).stdout + \
        subprocess.run(["docker", "logs", CONTAINER], capture_output=True, text=True).stderr


def last_link(to, path):
    """The newest link to `path` in an email sent to `to`."""
    for _ in range(20):
        text = log_text()
        blocks = text.split("Subject: ")
        for b in reversed(blocks):
            if f"To: {to}" in b:
                m = re.search(re.escape(BASE) + re.escape(path) + r"[^\s\"<]*", b)
                if m:
                    return m.group(0)
        time.sleep(0.5)
    return None


class User:
    n = 0

    def __init__(self, label):
        User.n += 1
        self.label = label
        self.s = requests.Session()
        self.ip = f"203.0.113.{User.n}"  # each person from their own address, as in real life

    def _fix_cookies(self):
        # The server marks cookies Secure; locally over http, keep sending them anyway.
        for c in self.s.cookies:
            c.secure = False

    def req(self, method, path, json=None, **kw):
        url = path if path.startswith("http") else API + path
        h = {"X-Forwarded-For": self.ip, "Origin": BASE, "Referer": BASE + "/"}
        tok = self.s.cookies.get("due_csrf")
        if tok:
            h["X-CSRFToken"] = tok
        r = self.s.request(method, url, json=json, headers=h, timeout=120, **kw)
        self._fix_cookies()
        return r

    def get(self, p, **kw):
        return self.req("GET", p, **kw)

    def post(self, p, json=None, **kw):
        return self.req("POST", p, json=json if json is not None else {}, **kw)

    def put(self, p, json=None):
        return self.req("PUT", p, json=json)

    def patch(self, p, json=None):
        return self.req("PATCH", p, json=json)

    def delete(self, p, json=None):
        return self.req("DELETE", p, json=json)

    def sign_in(self, email, pw):
        self.get("/auth/csrf")
        r = self.post("/auth/sign-in", {"email": email, "password": pw})
        self.email = email
        return r


def items_of(r):
    j = r.json()
    if isinstance(j, list):
        return j
    for k in ("items", "results", "rfis", "tasks", "risks", "teams", "members", "invitations", "entities", "vendors", "notifications"):
        if isinstance(j.get(k), list):
            return j[k]
    return []


def upload(u, key, name, body, parent_id=None, ct="application/pdf"):
    data = body.encode() if isinstance(body, str) else body
    payload = {"name": name, "content_type": ct, "size": len(data)}
    if parent_id:
        payload["parent_id"] = parent_id
    r = u.post(f"/projects/{key}/dataroom/uploads", payload)
    if r.status_code not in (200, 201):
        return r, None
    j = r.json()
    put = requests.put(j["url"] if "url" in j else j["upload"]["url"], data=data, headers=j.get("headers") or j.get("upload", {}).get("headers") or {"Content-Type": ct}, timeout=60)
    if put.status_code not in (200, 201):
        return put, None
    done = u.post(f"/projects/{key}/dataroom/uploads/{j['upload_id']}/complete")
    return done, (done.json() if done.ok else None)


def main():
    t0 = time.time()
    owner, sara, daniel = User("Seller owner (Ali)"), User("Seller teammate (Sara)"), User("Buyer A (Daniel)")
    bidder, vendor, stranger = User("Buyer B"), User("Vendor"), User("Stranger")

    # ---------------- Accounts and sign-in ----------------
    A = "Sign-in"
    check(A, "Seller owner signs in", owner.sign_in("seller@duedemo.example", DEMO_PW).ok)
    check(A, "Seller teammate signs in", sara.sign_in("seller.associate@duedemo.example", DEMO_PW).ok)
    check(A, "Buyer A signs in", daniel.sign_in("buyer1.team@duedemo.example", DEMO_PW).ok)
    bad = User("x"); r = bad.sign_in("seller@duedemo.example", "wrong password here")
    check(A, "Wrong password is refused", r.status_code in (400, 401, 403), r.status_code)
    check(A, "Signed-out visitor can't read data", User("anon").get("/projects").status_code in (401, 403))
    me = owner.get("/auth/me").json()
    check(A, "Owner is in Metis Legal", "Metis" in str(me), str(me)[:120])

    # Sign-up with email verification (link from the log)
    s_email = f"stranger.{RUN}@other.localhost"
    stranger.get("/auth/csrf")
    r = stranger.post("/auth/sign-up", {"name": "Sam Stranger", "email": s_email, "password": "Stranger-pass-2026!"})
    check(A, "New person can sign up", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    link = last_link(s_email, "/verify-email")
    check(A, "Verification email arrives (in log) with a live-address link", bool(link))
    if link:
        r = stranger.post("/auth/verify-email", {"token": link.split("token=")[1]})
        check(A, "Verification link confirms the email", r.ok, f"{r.status_code} {r.text[:150]}")
    r = stranger.sign_in(s_email, "Stranger-pass-2026!")
    check(A, "Verified newcomer signs in", r.ok, f"{r.status_code} {r.text[:150]}")
    r = stranger.post("/orgs", {"name": f"Rival Co {RUN}"})
    check(A, "Newcomer creates their own organization", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")

    # Password reset end to end
    r = sara.post("/auth/password/forgot", {"email": "seller.associate@duedemo.example"})
    link = last_link("seller.associate@duedemo.example", "/reset-password")
    check(A, "Password-reset email arrives with a link", r.ok and bool(link))
    if link:
        r = User("reset").post("/auth/password/reset", {"token": link.split("token=")[1], "password": "Sara-new-pass-2026!"})
        check(A, "Reset link sets a new password", r.ok, f"{r.status_code} {r.text[:150]}")
        r2 = User("reuse").post("/auth/password/reset", {"token": link.split("token=")[1], "password": "Another-pass-2026!"})
        check(A, "Reset link can't be used twice", not r2.ok, r2.status_code)
        sara = User("Seller teammate (Sara)")
        check(A, "Teammate signs in with the new password", sara.sign_in("seller.associate@duedemo.example", "Sara-new-pass-2026!").ok)

    # ---------------- Organization ----------------
    O = "Organization"
    members = items_of(owner.get("/orgs/members"))
    roles = {m.get("email") or m.get("user", {}).get("email"): m.get("role") for m in members}
    check(O, "Members list shows owner, teammate and buyer with roles", roles.get("buyer1.team@duedemo.example") == "CLIENT" and "seller.associate@duedemo.example" in roles, str(roles))
    b_email = f"bidder.b.{RUN}@buyer2.localhost"
    r = owner.post("/orgs/invitations", {"email": b_email, "role": "CLIENT", "name": "Bea Bidder"})
    check(O, "Owner invites a second buyer", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    inv_link = last_link(b_email, "/invitations/")
    check(O, "Invitation email arrives (in log)", bool(inv_link))
    r = daniel.post("/orgs/invitations", {"email": f"x{RUN}@x.localhost", "role": "MEMBER"})
    check(O, "Buyer can't invite people into the seller's organization", r.status_code in (403, 404), r.status_code)
    r = sara.post("/orgs/invitations", {"email": f"y{RUN}@x.localhost", "role": "ADMIN"})
    check(O, "Plain member can't hand out admin", r.status_code in (400, 403), r.status_code)

    # Buyer B signs up with the invited address and accepts
    bidder.get("/auth/csrf")
    r = bidder.post("/auth/sign-up", {"name": "Bea Bidder", "email": b_email, "password": "Bidder-B-pass-2026!"})
    check(O, "Invited buyer signs up", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    vlink = last_link(b_email, "/verify-email")
    if vlink:
        bidder.post("/auth/verify-email", {"token": vlink.split("token=")[1]})
    check(O, "Invited buyer signs in", bidder.sign_in(b_email, "Bidder-B-pass-2026!").ok)
    received = items_of(bidder.get("/orgs/invitations/received"))
    inv_id = inv_link.rstrip("/").split("/")[-1] if inv_link else (received[0]["id"] if received else None)
    r = bidder.post(f"/orgs/invitations/received/{inv_id}/accept")
    check(O, "Invited buyer accepts the invitation", r.ok, f"{r.status_code} {r.text[:150]}")
    r = stranger.post(f"/orgs/invitations/received/{inv_id}/accept")
    check(O, "Someone else can't accept that invitation", not r.ok, r.status_code)

    # ---------------- Project and teams ----------------
    P = "Project and teams"
    projects = items_of(owner.get("/projects"))
    atlas = next((p for p in projects if p["name"] == "Project Atlas"), None)
    check(P, "Owner sees both demo projects", len(projects) >= 2, [p["name"] for p in projects])
    key = atlas["slug"] if atlas else None
    K = f"/projects/{key}"
    teams = items_of(owner.get(f"{K}/teams"))
    by_name = {t["name"]: t for t in teams}
    check(P, "M&A project has managers and a Buy-side team", "Buy-side" in by_name and any(t.get("is_managers") for t in teams), list(by_name))
    buy_a = by_name.get("Buy-side")
    check(P, "Buyer A sees the project", any(p["slug"] == key for p in items_of(daniel.get("/projects"))))
    check(P, "Buyer B doesn't see it before being added", not any(p["slug"] == key for p in items_of(bidder.get("/projects"))))
    r = owner.post(f"{K}/teams", {"name": f"Bidder B {RUN}", "side": "BUY", "flags": ["createRFIs"]})
    check(P, "Owner creates a second bidder team", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    team_b = r.json() if r.ok else {}
    bea_id = next((m.get("id") or m.get("user_id") or m.get("user", {}).get("id") for m in items_of(owner.get("/orgs/members")) if (m.get("email") or m.get("user", {}).get("email")) == b_email), None)
    r = owner.post(f"{K}/teams/{team_b.get('id')}/members", {"user_id": bea_id})
    check(P, "Owner adds Buyer B to it", r.status_code in (200, 201, 204), f"{r.status_code} {r.text[:150]}")
    check(P, "Buyer B now sees the project", any(p["slug"] == key for p in items_of(bidder.get("/projects"))))
    r = daniel.post(f"{K}/teams", {"name": "sneaky", "side": "BUY", "flags": ["viewAllItems"]})
    check(P, "Buyer can't create teams or grant themselves access", r.status_code in (403, 404), r.status_code)
    if buy_a:
        r = daniel.patch(f"{K}/teams/{buy_a['id']}", {"flags": ["viewAllItems", "downloadAllItems"]})
        check(P, "Buyer can't widen their own team's access", r.status_code in (403, 404), r.status_code)
    r = daniel.patch(K, {"name": "Hacked"})
    check(P, "Buyer can't change project settings", r.status_code in (403, 404), r.status_code)
    check(P, "Stranger from another organization can't open the project", stranger.get(K).status_code == 404)

    # ---------------- Data room ----------------
    D = "Data room"
    folders = {}
    for name in ("01 Corporate", "02 Bidder B only", "03 Internal"):
        r = owner.post(f"{K}/dataroom/folders", {"name": f"{name} {RUN}"})
        folders[name] = r.json() if r.ok else {}
        check(D, f"Seller creates folder '{name}'", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    files = {}
    for folder, fname, body in (("01 Corporate", "Constitution.pdf", "%PDF-1.4 constitution " + RUN),
                                ("02 Bidder B only", "B-side letter.pdf", "%PDF-1.4 letter for B " + RUN),
                                ("03 Internal", "Board minutes.pdf", "%PDF-1.4 internal minutes " + RUN)):
        r, it = upload(owner, key, fname, body, folders[folder].get("id"))
        files[folder] = (it or {}, body)
        check(D, f"Seller uploads '{fname}' into {folder}", bool(it), f"{getattr(r, 'status_code', r)} {getattr(r, 'text', '')[:150]}")
    r, it = upload(sara, key, f"Teammate upload {RUN}.pdf", "%PDF teammate", folders["03 Internal"].get("id"))
    check(D, "Seller teammate can upload too", bool(it), f"{getattr(r, 'status_code', r)} {getattr(r, 'text', '')[:150]}")

    def share(folder, team, actions):
        return owner.put(f"{K}/dataroom/items/{folders[folder].get('id')}/access", {"entries": [{"team_id": team["id"], "actions": actions}]})
    if buy_a:
        r = share("01 Corporate", buy_a, ["view", "download"])
        check(D, "Seller shares 01 with Buyer A (view + download)", r.ok, f"{r.status_code} {r.text[:150]}")
    r = share("02 Bidder B only", team_b, ["view"])
    check(D, "Seller shares 02 with Buyer B (view only)", r.ok, f"{r.status_code} {r.text[:150]}")

    def names(u, parent=None):
        q = f"?parent={parent}" if parent else ""
        return {i["name"] for i in items_of(u.get(f"{K}/dataroom/items{q}"))}
    f03_early = files["03 Internal"][0].get("id")
    top_default = names(daniel)
    check(D, "Default Buy-side team ('View everything') sees every folder", all(any(n.startswith(x) for n in top_default) for x in ("01", "02", "03")), sorted(top_default))
    r = daniel.get(f"{K}/dataroom/items/{f03_early}/download-link")
    check(D, "...but can't download what wasn't shared for download", r.status_code in (403, 404), r.status_code)
    if buy_a:
        r = owner.patch(f"{K}/teams/{buy_a['id']}", {"flags": ["createRFIs"]})
        check(D, "Seller switches Buy-side to 'Only what's shared with them'", r.ok, f"{r.status_code} {r.text[:150]}")
    top_a, top_b, top_s = names(daniel), names(bidder), names(sara)
    check(D, "Buyer A sees folder 01 only", any(n.startswith("01") for n in top_a) and not any(n.startswith(("02", "03")) for n in top_a), sorted(top_a))
    check(D, "Buyer B sees folder 02 only", any(n.startswith("02") for n in top_b) and not any(n.startswith(("01", "03")) for n in top_b), sorted(top_b))
    check(D, "Seller teammate sees every folder", all(any(n.startswith(p) for n in top_s) for p in ("01", "02", "03")), sorted(top_s))
    check(D, "Buyer A sees the file in 01", "Constitution.pdf" in names(daniel, folders["01 Corporate"].get("id")))

    f01, f02, f03 = files["01 Corporate"][0].get("id"), files["02 Bidder B only"][0].get("id"), files["03 Internal"][0].get("id")
    r = daniel.get(f"{K}/dataroom/items/{f01}/download-link")
    got = requests.get(r.json()["url"], timeout=60).text if r.ok else ""
    check(D, "Buyer A downloads the shared file and gets the right content", got == files["01 Corporate"][1], f"{r.status_code} {got[:40]}")
    r = daniel.get(f"{K}/dataroom/items/{f01}/view-link")
    check(D, "Buyer A can open it in the viewer", r.ok, r.status_code)
    for who, fid, what in ((daniel, f02, "Buyer A can't see Buyer B's file"), (daniel, f03, "Buyer A can't see internal files"),
                           (bidder, f01, "Buyer B can't see Buyer A's file"), (bidder, f03, "Buyer B can't see internal files")):
        a = who.get(f"{K}/dataroom/items/{fid}").status_code
        b = who.get(f"{K}/dataroom/items/{fid}/download-link").status_code
        c = who.get(f"{K}/dataroom/items/{fid}/view-link").status_code
        check(D, what + " (by direct link too)", a == b == c == 404, (a, b, c))
    r = bidder.get(f"{K}/dataroom/items/{f02}/download-link")
    check(D, "View-only Buyer B can't download", r.status_code in (403, 404), r.status_code)
    check(D, "View-only Buyer B can still open it in the viewer", bidder.get(f"{K}/dataroom/items/{f02}/view-link").ok)
    s = daniel.get(f"{K}/dataroom/search?q={RUN}")
    s_names = {i.get("name") for i in items_of(s)} if s.ok else set()
    check(D, "Buyer A's search doesn't reveal other files", s.ok and not any(n and ("letter" in n or "minutes" in n) for n in s_names), sorted(s_names))
    r, it = upload(daniel, key, "buyer-upload.pdf", "%PDF x", folders["01 Corporate"].get("id"))
    check(D, "Buyer can't upload into the seller's data room", it is None, getattr(r, "status_code", r))
    r = daniel.post(f"{K}/dataroom/items/delete", {"item_ids": [f01]})
    check(D, "Buyer can't delete files", r.status_code in (403, 404), r.status_code)
    r = daniel.put(f"{K}/dataroom/items/{f01}/name", {"name": "renamed.pdf"})
    check(D, "Buyer can't rename files", r.status_code in (403, 404, 405), r.status_code)
    r = daniel.put(f"{K}/dataroom/items/{folders['02 Bidder B only'].get('id')}/access", {"entries": [{"team_id": buy_a["id"] if buy_a else "", "actions": ["view"]}]})
    check(D, "Buyer can't change who has access", r.status_code in (403, 404), r.status_code)
    r = daniel.post(f"{K}/dataroom/downloads", {"item_ids": [f01, f02, f03]})
    if r.ok:
        job = r.json()
        for _ in range(30):
            if job.get("status") == "ready":
                break
            time.sleep(1); job = daniel.get(f"{K}/dataroom/downloads/{job['id']}").json()
        check(D, "Buyer A's zip contains only what they may download", job.get("file_count") == 1, job.get("file_count"))
    else:
        check(D, "Buyer A's zip request refuses hidden files", r.status_code in (403, 404), r.status_code)
    r = owner.post(f"{K}/dataroom/downloads", {"item_ids": [folders["01 Corporate"].get("id")]})
    job = r.json() if r.ok else {}
    for _ in range(30):
        if job.get("status") == "ready":
            break
        time.sleep(1); job = owner.get(f"{K}/dataroom/downloads/{job.get('id')}").json()
    zip_ok = job.get("status") == "ready" and requests.get(job["parts"][0]["url"], timeout=60).content[:2] == b"PK"
    check(D, "Seller downloads a folder as a zip", zip_ok, str(job)[:150])
    act = owner.get(f"{K}/dataroom/activity")
    check(D, "Seller's activity log shows Buyer A's download", act.ok and "daniel" in act.text.lower(), act.status_code)
    check(D, "Buyer can't read the activity log", daniel.get(f"{K}/dataroom/activity").status_code in (403, 404))
    r = owner.post(f"{K}/dataroom/items/delete", {"item_ids": [f03]})
    dels = items_of(owner.get(f"{K}/dataroom/deletions"))
    check(D, "Seller deletes a file and it goes to the restore list", r.ok and len(dels) >= 1, f"{r.status_code} {len(dels)}")
    if dels:
        r = owner.post(f"{K}/dataroom/deletions/{dels[0]['id']}/restore")
        check(D, "Seller restores it", r.ok and f03 in {i['id'] for i in items_of(owner.get(f"{K}/dataroom/items?parent={folders['03 Internal'].get('id')}"))}, r.status_code)
    r = owner.get(f"{K}/dataroom/index-export")
    check(D, "Seller exports the data room index", r.ok and len(r.content) > 100, r.status_code)

    # ---------------- Requests (RFIs) ----------------
    R = "Requests"
    r = daniel.post(f"{K}/rfis", {"question": f"Buyer A: provide FY25 audited accounts {RUN}", "priority": "HIGH"})
    check(R, "Buyer A raises a request", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    ra = r.json() if r.ok else {}
    r = bidder.post(f"{K}/rfis", {"question": f"Buyer B: confidential question {RUN}"})
    check(R, "Buyer B raises a request", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    rb = r.json() if r.ok else {}
    qa = {x.get("question") for x in items_of(daniel.get(f"{K}/rfis"))}
    qb = {x.get("question") for x in items_of(bidder.get(f"{K}/rfis"))}
    check(R, "Buyer A doesn't see Buyer B's request", not any("Buyer B" in (q or "") for q in qa), qa)
    check(R, "Buyer B doesn't see Buyer A's request", not any("Buyer A" in (q or "") for q in qb), qb)
    check(R, "Buyer A can't open Buyer B's request by number", daniel.get(f"{K}/rfis/{rb.get('number')}").status_code == 404)
    qs = {x.get("question") for x in items_of(sara.get(f"{K}/rfis"))}
    check(R, "Seller teammate sees both buyers' requests", any("Buyer A" in (q or "") for q in qs) and any("Buyer B" in (q or "") for q in qs), qs)
    n = ra.get("number")
    r = sara.post(f"{K}/rfis/{n}/responses", {"body": "Private note: check with CFO", "private": True})
    check(R, "Seller teammate adds a private note", r.ok, f"{r.status_code} {r.text[:150]}")
    r = sara.post(f"{K}/rfis/{n}/responses", {"body": f"Accounts are in folder 01 {RUN}"})
    check(R, "Seller teammate answers the buyer", r.ok, f"{r.status_code} {r.text[:150]}")
    detail = daniel.get(f"{K}/rfis/{n}")
    check(R, "Buyer sees the answer", detail.ok and "Accounts are in folder 01" in detail.text)
    check(R, "Buyer doesn't see the seller's private note", detail.ok and "Private note" not in detail.text)
    resp_id = next((x["id"] for x in detail.json().get("responses", []) if "folder 01" in x.get("body", "")), None) if detail.ok else None
    r = owner.post(f"{K}/rfis/{n}/approve", {"response_id": resp_id})
    check(R, "Seller manager approves the answer", r.ok, f"{r.status_code} {r.text[:150]}")
    r = daniel.patch(f"{K}/rfis/{rb.get('number')}", {"question": "edited"})
    check(R, "Buyer A can't edit Buyer B's request", r.status_code == 404, r.status_code)
    r = daniel.delete(f"{K}/rfis/{n}")
    check(R, "Buyer can't delete requests", r.status_code in (403, 404), r.status_code)
    r = owner.get(f"{K}/rfis/export")
    check(R, "Seller exports requests to Excel", r.ok and r.content[:2] == b"PK", r.status_code)
    sid = next((m.get("id") or m.get("user_id") or m.get("user", {}).get("id") for m in members if (m.get("email") or m.get("user", {}).get("email")) == "seller.associate@duedemo.example"), None)
    r = owner.post(f"{K}/rfis", {"question": f"Seller: confirm lease terms {RUN}", "assignee_ids": [sid]})
    check(R, "Manager raises a request and assigns the teammate", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    check(R, "Assigned teammate is notified", "is assigned to you" in sara.get("/notifications").text)
    check(R, "...and gets an assignment email", bool(last_link("seller.associate@duedemo.example", f"/projects/{key}")))
    notes = daniel.get("/notifications")
    check(R, "Buyer is notified that their request was answered", "answer" in notes.text.lower(), [x.get("title") for x in items_of(notes)][:4])

    # ---------------- Review, risks, report ----------------
    V = "Review and risks"
    rq = daniel.get(f"{K}/reviews")
    rq_names = {i.get("name") for i in items_of(rq)}
    check(V, "Buyer's review list only shows files shared with them", rq.ok and "B-side letter.pdf" not in rq_names and "Board minutes.pdf" not in rq_names, sorted(rq_names))
    rv_b = daniel.get(f"{K}/reviews/{f01}")
    q_ids = [q.get("id") for sec in (rv_b.json().get("sections") or []) for q in (sec.get("questions") or [])] if rv_b.ok else []
    r = daniel.put(f"{K}/reviews/{f01}", {"question_id": q_ids[0] if q_ids else "x", "value": True})
    check(V, "Buyer can't answer the seller's review", r.status_code in (400, 403, 404), r.status_code)
    r = owner.post(f"{K}/risks", {"event": f"Change of control clause {RUN}", "risk_level": "HIGH"})
    check(V, "Seller adds a risk to the register", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    check(V, "Seller teammate sees the risk", f"Change of control clause {RUN}" in sara.get(f"{K}/risks").text)
    check(V, "Buyer can't read the risk register", daniel.get(f"{K}/risks").status_code in (403, 404))
    r = owner.get(f"{K}/risks/export")
    check(V, "Seller exports the risk register", r.ok, r.status_code)
    rev = sara.get(f"{K}/reviews")
    check(V, "Seller teammate opens the review list", rev.ok, rev.status_code)
    rv = sara.get(f"{K}/reviews/{f01}")
    check(V, "Seller teammate opens a document's review", rv.ok, f"{rv.status_code} {rv.text[:120]}")
    for fmt, magic in (("pdf", b"%PDF"), ("docx", b"PK")):
        r = owner.get(f"{K}/reports/export?as={fmt}")
        check(V, f"Seller downloads the report ({fmt})", r.ok and r.content[:len(magic)] == magic, r.status_code)
    check(V, "Buyer can't download the report", daniel.get(f"{K}/reports/export?as=pdf").status_code in (403, 404))
    r = owner.post(f"{K}/entities", {"name": f"Atlas Freight Pty Ltd {RUN}", "kind": "ORGANIZATION", "region": "AU", "abn": "51824753556"})
    check(V, "Seller records a party to the deal", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    check(V, "Buyer can't read the parties list", daniel.get(f"{K}/entities").status_code in (403, 404))

    # ---------------- Tasks ----------------
    T = "Tasks"
    sara_id = next((m.get("id") or m.get("user_id") or m.get("user", {}).get("id") for m in members if (m.get("email") or m.get("user", {}).get("email")) == "seller.associate@duedemo.example"), None)
    r = owner.post(f"{K}/tasks", {"title": f"Review the constitution {RUN}", "assignee_ids": [sara_id]})
    check(T, "Manager creates a task for the teammate", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    tk = r.json() if r.ok else {}
    mine = sara.get("/tasks?assignee=me")
    check(T, "Teammate sees it in My tasks", mine.ok and f"Review the constitution {RUN}" in mine.text)
    r = sara.post(f"{K}/tasks/{tk.get('number')}/comments", {"body": "On it"})
    check(T, "Teammate comments on the task", r.ok, f"{r.status_code} {r.text[:150]}")
    check(T, "Teammate is notified of the assignment", "constitution" in sara.get("/notifications").text.lower())
    check(T, "Buyer can't see the seller's tasks", f"Review the constitution {RUN}" not in daniel.get(f"{K}/tasks").text)

    # ---------------- Vendor questionnaire ----------------
    Q = "Vendor questionnaire"
    v_email = f"vendor.{RUN}@acme.localhost"
    r = owner.post("/vendors", {"name": f"Acme Supplies {RUN}", "email": v_email})
    check(Q, "Owner adds a vendor", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
    vend = r.json() if r.ok else {}
    qset = owner.post("/knowledge/questionnaire-sets", {"name": f"Supplier SAQ {RUN}"}).json()
    r = owner.patch(f"/knowledge/questionnaire-sets/{qset.get('id')}", {"questions": [
        {"question": "Do you have a modern slavery policy?", "priority": "High"},
        {"question": "Who audits your suppliers?", "details": "Name the firm", "priority": "Low"}]})
    check(Q, "Owner writes a 2-question questionnaire", r.ok and r.json().get("question_count") == 2, f"{r.status_code} {r.text[:150]}")
    r = owner.post("/projects/guided", {"kind": "SEND_QUESTIONNAIRE", "name": f"Supplier check {RUN}", "vendor_ids": [vend.get("id")],
                                        "questionnaire_set_ids": [qset.get("id")]})
    check(Q, "Owner sends a questionnaire project to the vendor", r.status_code in (200, 201), f"{r.status_code} {r.text[:200]}")
    gp = r.json().get("project", {}) if r.ok else {}
    vlink = last_link(v_email, "/invitations/")
    check(Q, "Vendor gets an invitation email", bool(vlink))
    vendor.get("/auth/csrf")
    vendor.post("/auth/sign-up", {"name": "Val Vendor", "email": v_email, "password": "Vendor-pass-2026!"})
    vl = last_link(v_email, "/verify-email")
    if vl:
        vendor.post("/auth/verify-email", {"token": vl.split("token=")[1]})
    check(Q, "Vendor signs in", vendor.sign_in(v_email, "Vendor-pass-2026!").ok)
    if vlink:
        r = vendor.post(f"/orgs/invitations/received/{vlink.rstrip('/').split('/')[-1]}/accept")
        check(Q, "Vendor accepts", r.ok, f"{r.status_code} {r.text[:150]}")
    vp = items_of(vendor.get("/projects"))
    check(Q, "Vendor sees only the questionnaire project", [p["slug"] for p in vp] == [gp.get("slug")], [p["name"] for p in vp])
    VK = f"/projects/{gp.get('slug')}"
    vr = items_of(vendor.get(f"{VK}/rfis"))
    check(Q, "Vendor sees their questions", len(vr) > 0, len(vr))
    if vr:
        r = vendor.post(f"{VK}/rfis/{vr[0]['number']}/responses", {"body": "Yes, we comply."})
        check(Q, "Vendor answers a question", r.ok, f"{r.status_code} {r.text[:150]}")
    qst = vendor.get(f"{VK}/rfis/questionnaires")
    check(Q, "Vendor sees questionnaire progress", qst.ok, qst.status_code)
    src = (qst.json().get("questionnaires") or [{}])[0] if qst.ok else {}
    body = {"set_id": src.get("id")} if src.get("kind") == "set" else {"template_id": src.get("id")}
    r = vendor.post(f"{VK}/rfis/questionnaires/submit", body)
    check(Q, "Vendor submits the questionnaire", r.ok, f"{r.status_code} {r.text[:150]} src={src}")
    check(Q, "Owner sees the submission", "submi" in owner.get(f"{VK}/rfis/questionnaires").text.lower())
    check(Q, "Vendor can't open the M&A project", vendor.get(K).status_code == 404)
    check(Q, "Vendor isn't listed among the org's vendors to themself", vendor.get("/vendors").status_code in (403, 404))

    # ---------------- Account security ----------------
    S = "Security"
    r = owner.get("/auth/me/security")
    check(S, "Owner opens security settings (2FA, passkeys, sessions)", r.ok, r.status_code)
    r = daniel.put("/orgs/members/" + str(sara_id), {"role": "OWNER"})
    check(S, "Buyer can't change anyone's role", r.status_code in (403, 404), r.status_code)
    no_csrf = requests.post(API + "/projects", json={"name": "x"}, cookies={c.name: c.value for c in sara.s.cookies}, headers={"Origin": "https://evil.example"}, timeout=30)
    check(S, "Requests from another website are refused (CSRF)", no_csrf.status_code == 403, no_csrf.status_code)
    r = owner.post("/auth/sign-out")
    check(S, "Sign-out ends the session", r.ok and owner.get("/projects").status_code in (401, 403))

    # ---------------- Bidder confidentiality ----------------
    C = "Confidentiality"
    for path in ["/orgs/members", "/dashboard", "/notifications", "/tasks", K, f"{K}/teams", f"{K}/dataroom/people",
                 f"{K}/rfis/people", f"{K}/tasks/people", f"{K}/rfis", f"{K}/metrics", "/projects/recent"]:
        r = daniel.get(path)
        leak = [w for w in ("bidder.b", "Bea Bidder", "Bidder B", "vendor.", "Val Vendor") if w.lower() in r.text.lower()]
        check(C, f"Buyer A learns nothing about Buyer B or the vendor from {path.replace(K, '<project>')}", not leak, f"{r.status_code} {leak}")
    r = bidder.get("/orgs/members")
    check(C, "Buyer B doesn't see Buyer A in the members list", "daniel" not in r.text.lower(), r.status_code)
    r = sara.get("/orgs/members")
    check(C, "Seller teammate still sees every member", all(x in r.text for x in ("buyer1.team@duedemo.example", b_email, v_email)), r.status_code)

    # ---------------- Two-step sign-in (authenticator app) ----------------
    M = "Two-step sign-in"
    import pyotp
    mu = User("2FA user"); mu.ip = "198.51.100.40"
    check(M, "Newcomer signs in (password only)", mu.sign_in(s_email, "Stranger-pass-2026!").ok)
    r = mu.post("/auth/me/totp")
    secret = r.json().get("secret") if r.ok else None
    check(M, "Authenticator setup returns a secret and QR code", bool(secret) and "qr" in r.json(), r.status_code)
    totp = pyotp.TOTP(secret or "JBSWY3DPEHPK3PXP")
    r = mu.post("/auth/me/totp/confirm", {"code": "000000"})
    check(M, "A wrong setup code is refused", r.status_code == 403, r.status_code)
    r = mu.post("/auth/me/totp/confirm", {"code": totp.now()})
    codes = r.json().get("recovery_codes", []) if r.ok else []
    check(M, "The right code turns two-step sign-in on and gives 10 recovery codes", r.ok and len(codes) == 10, f"{r.status_code} {len(codes)}")
    mu.post("/auth/sign-out")
    m2 = User("2FA user, new browser"); m2.ip = "198.51.100.41"
    r = m2.sign_in(s_email, "Stranger-pass-2026!")
    check(M, "Password alone now asks for the code", r.ok and r.json().get("mfa_required") is True, f"{r.status_code} {r.text[:120]}")
    check(M, "...and gives no access yet", m2.get("/projects").status_code in (401, 403))
    r = m2.post("/auth/sign-in/mfa", {"code": "123456" if totp.now() != "123456" else "654321"})
    check(M, "A wrong code is refused", r.status_code in (400, 403), r.status_code)
    r = m2.post("/auth/sign-in/mfa", {"code": totp.at(time.time() + 30)})
    check(M, "The right code completes sign-in", r.ok and m2.get("/projects").ok, f"{r.status_code} {r.text[:120]}")
    m3 = User("2FA user, lost phone"); m3.ip = "198.51.100.42"
    m3.sign_in(s_email, "Stranger-pass-2026!")
    r = m3.post("/auth/sign-in/mfa", {"recovery_code": codes[0] if codes else "x"})
    check(M, "A recovery code works when the phone is lost", r.ok, f"{r.status_code} {r.text[:120]}")
    m4 = User("2FA user, replay"); m4.ip = "198.51.100.43"
    m4.sign_in(s_email, "Stranger-pass-2026!")
    r = m4.post("/auth/sign-in/mfa", {"recovery_code": codes[0] if codes else "x"})
    check(M, "The same recovery code can't be used twice", r.status_code in (400, 403), r.status_code)
    # Turning it off is "sudo mode": fine within 10 minutes of signing in, otherwise the
    # password is asked again (an aged session is covered by tests/test_security.py).
    r = m2.post("/auth/reauth", {"password": "not the password"})
    check(M, "Re-confirming with the wrong password is refused", r.status_code == 403, r.status_code)
    r = m2.post("/auth/reauth", {"password": "Stranger-pass-2026!"})
    check(M, "Re-confirming with the right password works", r.ok, r.status_code)
    r = m2.delete("/auth/me/totp")
    check(M, "Two-step sign-in turns off from a freshly confirmed session", r.status_code == 204, r.status_code)
    m5 = User("2FA user, after"); m5.ip = "198.51.100.44"
    r = m5.sign_in(s_email, "Stranger-pass-2026!")
    check(M, "Password-only sign-in works again", r.ok and not r.json().get("mfa_required"), r.text[:120])

    # ---------------- Edge cases ----------------
    E = "Edge cases"
    owner = User("Seller owner (Ali)"); owner.sign_in("seller@duedemo.example", DEMO_PW)
    weird = "Ünïcødé 名前 📁 <img src=x onerror=alert(1)> " + "x" * 150
    r = owner.post(f"{K}/dataroom/folders", {"name": weird})
    check(E, "Folder with emoji, non-Latin text, an HTML-injection attempt and 200 chars is stored as plain text", r.ok and r.json().get("name") == " ".join(weird.split()), f"{r.status_code} {r.text[:120]}")
    r = owner.post(f"{K}/dataroom/folders", {"name": "   "})
    check(E, "Blank folder name is refused with a message", r.status_code in (400, 422) and r.json().get("message"), f"{r.status_code} {r.text[:120]}")
    r = owner.post(f"{K}/dataroom/folders", {"name": "a/b"})
    check(E, "Slash in a name is refused with a message", r.status_code == 422 and "slash" in r.text, r.status_code)
    r = owner.post(f"{K}/rfis", {"question": ""})
    check(E, "Empty request is refused with a message", r.status_code in (400, 422), r.status_code)
    r = owner.post(f"{K}/rfis", {"question": "Q " + "y" * 5000})
    check(E, "Very long request text is handled (saved or refused cleanly)", r.status_code in (200, 201, 400, 422), r.status_code)
    big = b"%PDF-1.4\n" + b"0" * (25 * 1024 * 1024)
    t1 = time.time(); r, it = upload(owner, key, f"big-{RUN}.pdf", big)
    check(E, f"25 MB upload goes straight to storage ({time.time() - t1:.1f}s)", bool(it), getattr(r, "status_code", r))
    r = owner.post(f"{K}/dataroom/uploads", {"name": "fake.pdf", "content_type": "application/pdf", "size": -5})
    check(E, "Negative file size is refused", r.status_code in (400, 422), r.status_code)
    r = owner.post("/orgs/invitations", {"email": b_email, "role": "CLIENT"})
    check(E, "Inviting someone who's already a member is refused", r.status_code in (400, 409, 422), f"{r.status_code} {r.text[:120]}")
    r = bidder.post(f"/orgs/invitations/received/{inv_id}/accept")
    print("   (second accept:", r.status_code, r.text[:160], ")")
    check(E, "Accepting the same invitation twice is harmless", r.status_code in (200, 400, 403, 404, 409) and r.json().get("message"), r.status_code)
    check(E, "...and the member is still in exactly once", sum(1 for m in items_of(owner.get("/orgs/members")) if (m.get("email") or m.get("user", {}).get("email")) == b_email) == 1)
    r = User("junk").post("/auth/verify-email", {"token": "not-a-real-token"})
    check(E, "A broken verification link gives a clear error", r.status_code in (400, 403) and "message" in r.json(), r.status_code)
    r = User("junk").post("/auth/password/reset", {"token": "garbage.token", "password": "Whatever-pass-2026!"})
    check(E, "A broken reset link gives a clear error", r.status_code in (400, 403), r.status_code)
    r = owner.get(f"{K}/dataroom/items/does-not-exist")
    check(E, "Unknown file id gives 404, not a crash", r.status_code == 404, r.status_code)
    r = owner.get("/projects/no-such-project")
    check(E, "Unknown project gives 404, not a crash", r.status_code == 404, r.status_code)
    r = owner.req("POST", f"{K}/rfis", data="{not json", headers=None) if False else requests.post(API + f"{K}/rfis", data="{not json", headers={"Content-Type": "application/json", "X-CSRFToken": owner.s.cookies.get("due_csrf") or "", "Origin": BASE, "X-Forwarded-For": owner.ip}, cookies={c.name: c.value for c in owner.s.cookies}, timeout=30)
    check(E, "Malformed request body gives 400, not a crash", r.status_code == 400, r.status_code)

    # Removing access takes effect at once
    r = owner.delete(f"{K}/teams/{team_b.get('id')}/members/{bea_id}")
    check(E, "Seller removes Buyer B from their team", r.status_code in (200, 204), f"{r.status_code} {r.text[:120]}")
    a = bidder.get(f"{K}/dataroom/items/{f02}").status_code
    p_ = any(x["slug"] == key for x in items_of(bidder.get("/projects")))
    check(E, "Buyer B loses the project and its files immediately", a == 404 and not p_, (a, p_))
    dan_id = next((m.get("id") or m.get("user_id") or m.get("user", {}).get("id") for m in items_of(owner.get("/orgs/members")) if (m.get("email") or m.get("user", {}).get("email")) == "buyer1.team@duedemo.example"), None)

    # Archived project is read-only
    r = owner.post(f"{K}/archive")
    check(E, "Seller archives the project", r.ok, f"{r.status_code} {r.text[:120]}")
    r = daniel.post(f"{K}/rfis", {"question": "after archive"})
    check(E, "Nobody can raise requests in an archived project", r.status_code in (400, 403, 409, 423), r.status_code)
    r, it = upload(owner, key, "after-archive.pdf", "%PDF x")
    check(E, "Nobody can upload to an archived project", it is None, getattr(r, "status_code", r))
    check(E, "Buyer can still read the archived data room", daniel.get(f"{K}/dataroom/items/{f01}/view-link").ok)
    r = owner.post(f"{K}/restore")
    check(E, "Seller restores the project", r.ok, f"{r.status_code} {r.text[:120]}")

    # Brute force
    att = User("attacker"); att.ip = "198.51.100.77"; att.get("/auth/csrf")
    codes = [att.post("/auth/sign-in", {"email": "seller@duedemo.example", "password": f"guess-{i}-wrong"}).status_code for i in range(12)]
    check(E, "Repeated wrong passwords are slowed down (429)", 429 in codes, codes)
    ok_other = User("legit"); ok_other.ip = "198.51.100.78"
    check(E, "...without locking out the real owner from elsewhere", ok_other.sign_in("seller@duedemo.example", DEMO_PW).ok)

    # ---------------- Summary ----------------
    passed = sum(1 for x in RESULTS if x[2])
    print(f"\n{passed}/{len(RESULTS)} passed in {time.time() - t0:.0f}s")
    for a, n, ok, d in RESULTS:
        if not ok:
            print(f"  FAILED [{a}] {n}: {d}")


if __name__ == "__main__":
    main()
