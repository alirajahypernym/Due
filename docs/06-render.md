# Deploying on Render

There are two Blueprints:

- **`render.yaml`: the free test version.** This is what the customer tries first. It needs no email or payment accounts, only a free Backblaze B2 bucket for files.
- **`render.production.yaml`: the full setup** for real use, on paid plans. See the section at the end.

## Free test version

| Name | What it is |
|---|---|
| due | The app and the API in one free service (the `Dockerfile` at the root) |
| due-redis | Cache, sessions, live notifications (free) |
| due-db | Postgres 17 (free) |

How the free version differs from the real one:

- **Email.** Messages are written to the service's log instead of being sent: Render → due → **Logs**. To get a sign-up confirmation or invite link to someone, search the log for their address and copy the link from there.
- **Background jobs.** Emails, zip downloads and Word/PowerPoint previews run during the request, because the free plan has no separate worker.
- **Demo data.** Two things are created on first start. The first is a basic demo organization. The second is **Project Harbour**, a realistic sell-side deal: the sale of Coastal Freight Holdings Pty Ltd, with two competing bidders. It has 21 PDF, Word and Excel documents shared per bidder, requests and answers, document reviews, a risk register, tasks, parties to the deal, an activity history, a vendor questionnaire and vendors. Every demo account uses the same password, shown as `DEV_SEED_PASSWORD` under Render → due → **Environment**:

  | Sign in as | Name | Role | What they see |
  |---|---|---|---|
  | `seller@duedemo.example` | Ali | Seller: owner (Metis Legal, the seller's lawyers) | Everything |
  | `seller.partner@duedemo.example` | James | Seller: partner (admin) | Everything; approves answers |
  | `seller.team@duedemo.example` | Priya | Seller: team | Reviews, answers requests |
  | `seller.associate@duedemo.example` | Sara | Seller: associate | Reviews, tasks |
  | `seller.cfo@duedemo.example` | Michael | Seller: the client's CFO | Uploads, answers requests |
  | `buyer1@duedemo.example` | Emma | Bidder 1 (Northbridge Capital) | Folders 01-06; Bidder 1's requests only |
  | `buyer1.team@duedemo.example` | Daniel | Bidder 1's teammate | Same as Emma |
  | `buyer2@duedemo.example` | Liam | Bidder 2 (Harbour Point Partners) | Folders 01-03, 05, 06 (03 view-only); Bidder 2's requests only |
  | `vendor@duedemo.example` | Grace | Vendor (Pacific Pallets Co) | Its supplier questionnaire only |

  All of them use one password: `DEV_SEED_PASSWORD`. To change it, edit that value in Render → due → **Environment**; every demo account picks it up on the next start. The `.example` emails can never be real inboxes, so nothing reaches anyone once real email is switched on.

### 1. A Backblaze B2 bucket (free, no card)

1. Sign up at backblaze.com and choose B2 Cloud Storage.
2. **Buckets → Create a Bucket**: give it a unique name (for example `due-poc-files`) and make it **Private**. On the bucket's card, note its **Endpoint**, for example `s3.us-west-004.backblazeb2.com`. The region is the part in the middle: `us-west-004`.
3. **Application Keys → Add a New Application Key**: choose **Allow access to Bucket(s): All**, **Type of Access: Read and Write**. Note the **keyID** and the **applicationKey**. B2 shows the key only once.

You don't need to set up CORS yourself: the app sets the bucket's CORS rule each time it starts. If it couldn't, the log says `WARNING: the bucket has no CORS rule`.

### 2. Create it on Render

1. In Render, go to **New → Blueprint**, connect GitHub and pick the repository. Render reads `render.yaml`.
2. Fill in the values it asks for:

   | Value | Example |
   |---|---|
   | `S3_ENDPOINT_URL` | `https://s3.us-west-004.backblazeb2.com` |
   | `S3_REGION` | `us-west-004` |
   | `S3_BUCKET` | `due-poc-files` |
   | `S3_ACCESS_KEY` | the keyID |
   | `S3_SECRET_KEY` | the applicationKey |

3. Click **Apply**. The first build takes about 10–15 minutes.
4. Open the address Render shows for **due** (for example `https://due-xxxx.onrender.com`), and sign in with the demo account. Upload a file to check that the bucket works.

After that, every push to `main` redeploys it.

## Full setup (paid plans)

`render.production.yaml` runs the parts separately: a public web app, a private API, a Celery worker, Redis and Postgres. It sends real email through an SMTP provider and stores files in AWS S3. Use it when the customer provides their email, storage, Google and Stripe details. To create it, choose **New → Blueprint** and set the Blueprint path to `render.production.yaml`.

| Name | What it is | Plan in the file |
|---|---|---|
| due-web | The app people open. It is the only public service; `/api` goes through it to the API. | Starter |
| due-api | Django API. It is private, with no public URL. Migrations run before each deploy. | Starter |
| due-worker | Celery: emails, zip downloads, Word/PowerPoint previews, imports | Starter |
| due-redis | Cache, sessions, the Celery queue | Starter |
| due-db | Postgres 17 | Basic 1 GB |

### An S3 bucket for files

1. In AWS, create a bucket in `ap-southeast-2`. Leave "Block all public access" on.
2. Under Permissions → CORS, paste this, with the app's address in place of the example:

   ```json
   [{
     "AllowedMethods": ["GET", "PUT", "HEAD"],
     "AllowedOrigins": ["https://due-web.onrender.com"],
     "AllowedHeaders": ["Content-Type", "If-None-Match"],
     "ExposeHeaders": ["ETag", "Content-Length", "Content-Disposition"],
     "MaxAgeSeconds": 3000
   }]
   ```

3. Create an IAM user with an access key. Give it this policy, with your bucket's name in place of `due-files`:

   ```json
   {"Version": "2012-10-17", "Statement": [
     {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::due-files/*"},
     {"Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::due-files"}
   ]}
   ```

### Email

Any SMTP provider works: Amazon SES, Postmark, Resend, Brevo, and so on. You need its host, a username and password, and a sending address on a verified domain.

### Values Render asks for

| Value | What to enter |
|---|---|
| `FRONTEND_URL` | The due-web address, e.g. `https://due-web.onrender.com` |
| `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | From the bucket above |
| `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` | From the email provider |
| `DEFAULT_FROM_EMAIL` | e.g. `Due <no-reply@doitwithdue.com>` |
| `GOOGLE_CLIENT_ID` | Optional; empty hides "Sign in with Google" |
| `STRIPE_*` | Optional; empty means "Pick a plan" can't take payment |

### Your own domain

1. In due-web → Settings → Custom domains, add `app.doitwithdue.com` and follow Render's DNS steps.
2. Set `FRONTEND_URL` on due-api to `https://app.doitwithdue.com`.
3. Add the new address to the bucket's CORS.
4. Google sign-in only: add the address to the Google client's authorised origins.

### Good to know

- **Stripe webhooks** go to `https://<your address>/api/v1/billing/webhook`.
- **Django admin** is not reachable on Render: the API is private, and in production the admin only answers from allowed networks. For operator commands, use due-api → **Shell**, for example `python manage.py copy_project --project=… --to-org=… --as=…`.
- **Moving the live data across** (`migrate_legacy`, `relocate_objects`) also runs from due-api → Shell, once the customer provides the production database and bucket access. The README explains it.
- **Visitor addresses** are used for sign-in limits and the audit log. After the first sign-in, check that the audit log shows your real IP. If it shows a `10.x` address, raise `TRUSTED_PROXY_COUNT` by one.
