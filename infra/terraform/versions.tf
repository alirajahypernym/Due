terraform {
  required_version = ">= 1.9"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  # State lives in S3 with native locking. Create the bucket once by hand
  # (see infra/README.md), then `terraform init -backend-config=backend.hcl`.
  backend "s3" {}
}

provider "aws" {
  region = var.region
  default_tags {
    tags = { app = "due", env = var.env, managed_by = "terraform" }
  }
}

# CloudFront and ACM for CloudFront need us-east-1; the load balancer's
# certificate is regional, so this alias is only for future use.
data "aws_caller_identity" "me" {}
data "aws_availability_zones" "az" { state = "available" }
