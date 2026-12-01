# Running Due on AWS

```
             Route 53 ─▶ ALB (HTTPS only, TLS 1.2+, WAF)
                          │ /api/*, /static/*    │ /admin/* (allowed networks only)    │ everything else
                          ▼                      ▼                                       ▼
                     ECS service "api"  ◀── Cloud Map api.due.internal ──  ECS service "web" (Next.js)
                     (gunicorn, Django)                                     
                          │        ECS service "worker" (Celery)      one-off task "manage"
                          ▼                    ▼                                ▼
                RDS Postgres 17 · ElastiCache Redis (TLS, auth) · S3 (private, KMS, versioned) · SES (DKIM)
```

Everything lives in `infra/terraform`. Application secrets are in Secrets Manager:

- RDS manages and rotates the database password itself.
- One `due-<env>/app` secret holds the Django key, the Redis URL, and the Stripe and legacy settings.

Tasks reach AWS through their IAM role. GitHub deploys through OIDC, so no AWS keys are stored anywhere.

## First-time setup

1. **Terraform state bucket** (once per account):

   ```bash
   aws s3api create-bucket --bucket due-terraform-state-<account> --create-bucket-configuration LocationConstraint=ap-southeast-2
   ```

   ```bash
   aws s3api put-bucket-versioning --bucket due-terraform-state-<account> --versioning-configuration Status=Enabled
   ```

2. Copy `backend.hcl.example` to `backend.hcl` and `prod.tfvars.example` to `prod.tfvars`. Fill both in.
3. Push a first image of each app. The ECR repositories are created by the first apply, so the first apply uses a public placeholder image (for example `nginx`) and the first deploy replaces it.

   ```bash
   cd infra/terraform && terraform init -backend-config=backend.hcl && terraform apply -var-file=prod.tfvars
   ```

4. Fill in the secrets Terraform leaves empty:

   ```bash
   aws secretsmanager put-secret-value --secret-id due-prod/app --secret-string file://app-secret.json
   ```

   The file holds `DJANGO_SECRET_KEY` and `REDIS_URL`; keep the values Terraform generated. It also holds `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and, during cutover only, `LEGACY_DATABASE_URL`. Delete the file afterwards.

5. **GitHub:** create an environment named `prod`, and protect it with required reviewers. Set its variables `AWS_REGION`, `ECS_CLUSTER` (`due-prod`) and `DEPLOY_ROLE_ARN` (from `terraform output`).
6. **Stripe:** point a webhook at `https://<domain>/api/v1/billing/webhook` with the five events listed in the main README. Set the price ids as `STRIPE_PRICE_TEAMS_MONTH` and `STRIPE_PRICE_TEAMS_YEAR`: add them to `api_environment` in `ecs.tf`, or to the secret.
7. **SES:** the domain is verified through the DKIM records Terraform writes. Ask AWS to move the account out of the SES sandbox before launch.

## Deploying

Push a tag:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

The `deploy` workflow then:

1. builds and pushes both images (tagged with the version);
2. registers new task definitions;
3. runs `manage.py migrate` as a one-off task, and stops if that fails;
4. rolls the three services and waits until they are stable.

ECS's circuit breaker rolls a service back if its new tasks don't become healthy.

Migrations must stay compatible with the previous release for the length of a rolling deploy: add first, remove in a later release.

## Running a one-off command

```bash
aws ecs run-task --cluster due-prod --launch-type FARGATE --task-definition due-prod-manage \
  --network-configuration "awsvpcConfiguration={subnets=[<private subnet ids>],securityGroups=[<tasks sg>]}" \
  --overrides '{"containerOverrides":[{"name":"manage","command":["python","manage.py","createsuperuser","--noinput","--email","ops@example.com"]}]}'
```

The subnet and security group ids come from `terraform output`. Logs go to CloudWatch under `/due/prod/manage`.

A staff account must also set up an authenticator app (Account → Security in Due) before the admin lets it in.

## Cutover from the legacy platform (v0.0.28)

The migrator keeps every id, so links, bookmarks and emails keep working. It is idempotent: run it early to rehearse, then again at cutover for the changes since.

**Rehearse (days before):**

1. Restore a snapshot of the production database to a temporary RDS instance that the tasks can reach. Put its URL in the app secret as `LEGACY_DATABASE_URL`.
2. Set `legacy_bucket` in the tfvars and apply. This gives the tasks read access to the old bucket.
3. Against a staging environment, run:
   - `manage.py migrate_legacy --dry-run --report /tmp/r.txt`
   - then `manage.py migrate_legacy`
   - then `manage.py relocate_objects`
4. Read both reports:
   - "Needs attention" lists rows a person must look at, for example two accounts whose emails differ only in case, or a template with only v1 content.
   - The "Compared" table shows legacy counts beside the new ones.
5. Sign in as a few real users (legacy passwords keep working), open their projects, and check the data room, requests, risks, reports and tasks.

**Cutover (the night):**

1. Put the legacy app into maintenance mode, so no more writes happen.
2. Take a final snapshot, restore it, and point `LEGACY_DATABASE_URL` at it.
3. Run `migrate_legacy` (it adds only what changed since the rehearsal), then `relocate_objects`, and then, if Stripe is set, `migrate_legacy --steps counters --stripe-sync`.
4. Check the reports again.
5. Move the DNS record for the app's domain to the new load balancer. Terraform owns `aws_route53_record.app`, so apply with the production domain.
6. Watch the CloudWatch alarms and the `/due/prod/api` logs.

**What people notice:**

- Everyone signs in again (sessions aren't carried over).
- Each password is upgraded to Argon2 on its first use.
- Per-person document grants appear as one-person teams named "<name> (individual access)".

**Afterwards:**

- Remove `LEGACY_DATABASE_URL` from the secret.
- Set `legacy_bucket` back to empty.
- Delete the temporary RDS instance.
- Keep the legacy bucket read-only for 90 days.

**Rolling back:** until DNS moves, nothing has changed for users. After it moves, point DNS back at the legacy load balancer and take legacy out of maintenance mode. Anything written in the new app since then would need copying back by hand. Decide a go/no-go time.

## Costs to expect (ap-southeast-2, production sizes)

These are the large items:

- two NAT gateways
- Multi-AZ RDS (db.t4g.medium)
- a two-node Redis
- the load balancer and WAF
- about 5 Fargate tasks

Staging can use `env = "staging"`, which drops Multi-AZ and the Redis replica.
