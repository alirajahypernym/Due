resource "aws_ecs_cluster" "main" {
  name = local.name
  setting {
    name  = "containerInsights"
    value = "enhanced"
  }
}

resource "aws_service_discovery_private_dns_namespace" "internal" {
  name = "due.internal"
  vpc  = aws_vpc.main.id
}

resource "aws_service_discovery_service" "api" {
  name = "api"
  dns_config {
    namespace_id = aws_service_discovery_private_dns_namespace.internal.id
    dns_records {
      type = "A"
      ttl  = 10
    }
  }
}

resource "aws_cloudwatch_log_group" "app" {
  for_each          = toset(["api", "worker", "web", "manage"])
  name              = "/due/${var.env}/${each.key}"
  retention_in_days = 90
}

locals {
  db_secret  = aws_db_instance.main.master_user_secret[0].secret_arn
  app_secret = aws_secretsmanager_secret.app.arn

  # Configuration shared by the API, the worker and one-off tasks.
  api_environment = [
    { name = "DJANGO_DEBUG", value = "false" },
    { name = "DJANGO_ALLOWED_HOSTS", value = "${var.domain},api.due.internal" },
    { name = "FRONTEND_URL", value = "https://${var.domain}" },
    { name = "CSRF_TRUSTED_ORIGINS", value = "https://${var.domain}" },
    { name = "DB_HOST", value = aws_db_instance.main.address },
    { name = "DB_NAME", value = "due" },
    { name = "S3_BUCKET", value = aws_s3_bucket.files.bucket },
    { name = "S3_REGION", value = var.region },
    { name = "AWS_REGION", value = var.region },
    { name = "EMAIL_BACKEND", value = "apps.core.ses.SESEmailBackend" },
    { name = "DEFAULT_FROM_EMAIL", value = "Due <no-reply@${var.mail_domain}>" },
    { name = "SES_CONFIGURATION_SET", value = aws_sesv2_configuration_set.main.configuration_set_name },
    { name = "ADMIN_ALLOWED_NETWORKS", value = join(",", var.admin_cidrs) },
    { name = "TRUSTED_PROXY_COUNT", value = "1" },
    { name = "WEBAUTHN_RP_ID", value = var.domain },
    { name = "GOOGLE_CLIENT_ID", value = var.google_client_id },
    { name = "LEGACY_S3_BUCKET", value = var.legacy_bucket },
  ]
  api_secrets = [
    { name = "DB_USER", valueFrom = "${local.db_secret}:username::" },
    { name = "DB_PASSWORD", valueFrom = "${local.db_secret}:password::" },
    { name = "DJANGO_SECRET_KEY", valueFrom = "${local.app_secret}:DJANGO_SECRET_KEY::" },
    { name = "REDIS_URL", valueFrom = "${local.app_secret}:REDIS_URL::" },
    { name = "STRIPE_SECRET_KEY", valueFrom = "${local.app_secret}:STRIPE_SECRET_KEY::" },
    { name = "STRIPE_WEBHOOK_SECRET", valueFrom = "${local.app_secret}:STRIPE_WEBHOOK_SECRET::" },
    { name = "LEGACY_DATABASE_URL", valueFrom = "${local.app_secret}:LEGACY_DATABASE_URL::" },
  ]
  logging = { for k in ["api", "worker", "web", "manage"] : k => {
    logDriver = "awslogs"
    options   = { "awslogs-group" = aws_cloudwatch_log_group.app[k].name, "awslogs-region" = var.region, "awslogs-stream-prefix" = k }
  } }
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${local.name}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 1024
  memory                   = 2048
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.app.arn
  runtime_platform {
    cpu_architecture        = "X86_64"
    operating_system_family = "LINUX"
  }
  container_definitions = jsonencode([{
    name                   = "api"
    image                  = var.api_image
    essential              = true
    readonlyRootFilesystem = false
    portMappings           = [{ containerPort = 8000, protocol = "tcp" }]
    environment            = local.api_environment
    secrets                = local.api_secrets
    logConfiguration       = local.logging["api"]
    healthCheck = {
      command     = ["CMD-SHELL", "python -c \"import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/healthz')\""]
      interval    = 15
      retries     = 3
      startPeriod = 30
    }
  }])
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "${local.name}-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 1024
  memory                   = 4096 # zip builds hold parts in memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.app.arn
  ephemeral_storage { size_in_gib = 60 }
  container_definitions = jsonencode([{
    name             = "worker"
    image            = var.api_image
    essential        = true
    command          = ["celery", "-A", "config", "worker", "-l", "info", "--concurrency", "4", "--max-tasks-per-child", "200"]
    environment      = local.api_environment
    secrets          = local.api_secrets
    logConfiguration = local.logging["worker"]
  }])
}

# One-off tasks: `migrate`, `migrate_legacy`, `relocate_objects`, `createsuperuser`.
# Run with `aws ecs run-task --overrides` (see infra/README.md).
resource "aws_ecs_task_definition" "manage" {
  family                   = "${local.name}-manage"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 2048
  memory                   = 8192
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.app.arn
  container_definitions = jsonencode([{
    name             = "manage"
    image            = var.api_image
    essential        = true
    command          = ["python", "manage.py", "migrate", "--noinput"]
    environment      = local.api_environment
    secrets          = local.api_secrets
    logConfiguration = local.logging["manage"]
  }])
}

resource "aws_ecs_task_definition" "web" {
  family                   = "${local.name}-web"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn
  container_definitions = jsonencode([{
    name             = "web"
    image            = var.web_image
    essential        = true
    portMappings     = [{ containerPort = 3000, protocol = "tcp" }]
    logConfiguration = local.logging["web"]
  }])
}

locals {
  services = {
    api    = { task = aws_ecs_task_definition.api.arn, count = var.api_count, tg = aws_lb_target_group.api.arn, port = 8000 }
    web    = { task = aws_ecs_task_definition.web.arn, count = var.web_count, tg = aws_lb_target_group.web.arn, port = 3000 }
    worker = { task = aws_ecs_task_definition.worker.arn, count = var.worker_count, tg = null, port = null }
  }
}

resource "aws_ecs_service" "svc" {
  for_each               = local.services
  name                   = each.key
  cluster                = aws_ecs_cluster.main.id
  task_definition        = each.value.task
  desired_count          = each.value.count
  launch_type            = "FARGATE"
  enable_execute_command = false
  propagate_tags         = "SERVICE"
  network_configuration {
    subnets         = aws_subnet.private[*].id
    security_groups = [aws_security_group.tasks.id]
  }
  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  dynamic "load_balancer" {
    for_each = each.value.tg == null ? [] : [1]
    content {
      target_group_arn = each.value.tg
      container_name   = each.key
      container_port   = each.value.port
    }
  }
  dynamic "service_registries" {
    for_each = each.key == "api" ? [1] : []
    content { registry_arn = aws_service_discovery_service.api.arn }
  }
  # Deploys register new task definitions; Terraform doesn't roll them back.
  lifecycle { ignore_changes = [task_definition, desired_count] }
  depends_on = [aws_lb_listener.https]
}

resource "aws_appautoscaling_target" "svc" {
  for_each           = { for k, v in local.services : k => v if k != "worker" }
  service_namespace  = "ecs"
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.svc[each.key].name}"
  scalable_dimension = "ecs:service:DesiredCount"
  min_capacity       = each.value.count
  max_capacity       = each.value.count * 4
}

resource "aws_appautoscaling_policy" "cpu" {
  for_each           = aws_appautoscaling_target.svc
  name               = "${each.key}-cpu"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = each.value.service_namespace
  resource_id        = each.value.resource_id
  scalable_dimension = each.value.scalable_dimension
  target_tracking_scaling_policy_configuration {
    target_value = 60
    predefined_metric_specification { predefined_metric_type = "ECSServiceAverageCPUUtilization" }
  }
}
