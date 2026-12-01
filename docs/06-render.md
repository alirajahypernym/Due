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

  | Sign in as | Role | What they see |
  |---|---|---|
  | `demo@due.localhost` (Ali Raja) | Owner, Metis Legal (seller's lawyers) | Everything |
  | `james.whitfield@metislegal.example` | Partner (admin) | Everything; approves answers |
  | `priya.nair@metislegal.example` | Senior associate | Reviews, answers requests |
  | `michael.torres@coastalfreight.example` | Seller's CFO | Uploads and answers requests |
  | `emma.clarke@northbridgecapital.example` | Bidder: Northbridge Capital | Folders 01-06; Northbridge's requests only |
  | `daniel@buyer.localhost` | Bidder: Northbridge Capital | Same as Emma |
  | `liam.chen@harbourpoint.example` | Bidder: Harbour Point Partners | Folders 01-03, 05, 06 (folder 03 view-only); Harbour Point's requests only |
- **Free plan limits:**
  - The service sleeps after 15 minutes without visitors, and the next visit takes about a minute to wake it.
  - Render deletes free databases after 30 days unless upgraded.
  - There is 512 MB of memory, so large Word or PowerPoint previews may fail.
  - Google sign-in and Stripe are off. Because nothing can be bought, trials can use paid features such as report downloads (`ENFORCE_PAID_FEATURES=false`).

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
