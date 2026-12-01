# Deploying on Render

`render.yaml` at the root of the repository describes the whole setup, so Render builds it in one go.

| Name | What it is | Plan in the file |
|---|---|---|
| due-web | The app people open. It is the only public service; `/api` goes through it to the API. | Starter |
| due-api | Django API. It is private, with no public URL. Migrations run before each deploy. | Starter |
| due-worker | Celery: emails, zip downloads, Word/PowerPoint previews, imports | Starter |
| due-redis | Cache, sessions, the Celery queue | Starter |
| due-db | Postgres 17 | Basic 1 GB |

All five services are in Singapore, the Render region closest to Australia. Plans can be raised later in the dashboard. A larger data room or many users at once calls for Standard on due-api and due-worker; LibreOffice previews also like the extra memory.

## Before you start: two outside services

Render has neither file storage nor email, so you need these first.

### 1. An S3 bucket for files

Uploads go from the browser straight to the bucket; they never pass through Render.

1. In AWS, create a bucket, for example `due-files`, in `ap-southeast-2`. Leave "Block all public access" on.
2. Under Permissions → CORS, paste this, with your app's address in place of the example:

   ```json
   [{
     "AllowedMethods": ["GET", "PUT", "HEAD"],
     "AllowedOrigins": ["https://due-web.onrender.com"],
     "AllowedHeaders": ["Content-Type", "If-None-Match"],
     "ExposeHeaders": ["ETag", "Content-Length", "Content-Disposition"],
     "MaxAgeSeconds": 3000
   }]
   ```

3. Create an IAM user with an access key. Give it this policy, and nothing more:

   ```json
   {"Version": "2012-10-17", "Statement": [
     {"Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:CopyObject"], "Resource": "arn:aws:s3:::due-files/*"},
     {"Effect": "Allow", "Action": ["s3:ListBucket"], "Resource": "arn:aws:s3:::due-files"}
   ]}
   ```

### 2. An SMTP account for email

Any provider works: Amazon SES (SMTP credentials), Postmark, Resend, Brevo, and so on. You need its host, a username and password, and a sending address on a domain you have verified with that provider.

## Create the services

1. Push this repository to GitHub.
2. In Render, go to **New → Blueprint**, connect GitHub, and pick the repository. Render reads `render.yaml`.
3. Render asks for these values:

   | Value | What to enter |
   |---|---|
   | `FRONTEND_URL` | `https://due-web.onrender.com`. If Render gives the service a different address, put that here and in the bucket's CORS. |
   | `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | From step 1 above |
   | `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` | From step 2 above |
   | `DEFAULT_FROM_EMAIL` | e.g. `Due <no-reply@doitwithdue.com>` |
   | `GOOGLE_CLIENT_ID` | Optional; leaving it empty hides "Sign in with Google" |
   | `STRIPE_*` | Optional; empty means "Pick a plan" can't take payment yet |

4. Click **Apply**. The first build takes about 10 minutes, because the API image includes LibreOffice. The API runs the database migrations on its own before it starts.
5. Open `https://due-web.onrender.com` and sign up. The verification email shows whether email works; uploading a file shows whether the bucket works.

After that, every push to `main` redeploys only what changed: `frontend/` rebuilds due-web, and `backend/` rebuilds due-api and due-worker.

## Your own domain

1. In due-web → Settings → Custom domains, add `app.doitwithdue.com` and follow Render's DNS steps.
2. Set `FRONTEND_URL` on due-api to `https://app.doitwithdue.com`.
3. Add the new address to the bucket's CORS.
4. Google sign-in only: add the address to the Google client's authorised origins.

## Good to know

- **Stripe webhooks** go to `https://<your address>/api/v1/billing/webhook`, through due-web.
- **Django admin** is not reachable on Render: the API is private, and in production the admin only answers from allowed networks. Day-to-day work happens in the app. For operator commands, use due-api → Shell. Examples: `python manage.py copy_project --project=… --to-org=… --as=…`, or `createsuperuser`.
- **Moving the live data across** (`migrate_legacy`, `relocate_objects`) also runs from due-api → Shell, once the customer provides the production database and bucket access. The README explains it.
- **Visitor addresses** are used for sign-in limits and the audit log. After the first sign-in, check that the audit log shows your real IP. If it shows a `10.x` address instead, raise `TRUSTED_PROXY_COUNT` on due-api by one.
