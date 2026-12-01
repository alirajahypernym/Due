# Application secrets in one Secrets Manager entry. Terraform creates it with
# a generated Django key; Stripe values are filled in by hand (console or
# CLI) and Terraform never overwrites them.

resource "random_password" "django" {
  length  = 64
  special = false
}

resource "aws_secretsmanager_secret" "app" {
  name = "${local.name}/app"
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id
  secret_string = jsonencode({
    DJANGO_SECRET_KEY     = random_password.django.result
    REDIS_URL             = "rediss://:${random_password.redis.result}@${aws_elasticache_replication_group.main.primary_endpoint_address}:6379/0"
    STRIPE_SECRET_KEY     = ""
    STRIPE_WEBHOOK_SECRET = ""
    LEGACY_DATABASE_URL   = ""
  })
  lifecycle { ignore_changes = [secret_string] }
}
