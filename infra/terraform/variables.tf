variable "region" {
  type    = string
  default = "ap-southeast-2"
}
variable "env" {
  type        = string
  description = "prod or staging"
}
variable "domain" {
  type        = string
  description = "The app's host, e.g. app.doitwithdue.com"
}
variable "zone_id" {
  type        = string
  description = "Route 53 hosted zone that holds var.domain"
}
variable "mail_domain" {
  type        = string
  description = "Domain emails are sent from, e.g. doitwithdue.com"
}
variable "api_image" {
  type        = string
  description = "ECR image (repo:tag) for the API, worker and one-off tasks"
}
variable "web_image" {
  type = string
}
variable "admin_cidrs" {
  type        = list(string)
  description = "Networks allowed to reach /admin/ (office, VPN)"
}
variable "github_repo" {
  type        = string
  description = "owner/name of the repository allowed to deploy (OIDC)"
}
variable "legacy_bucket" {
  type        = string
  default     = ""
  description = "The v0.0.28 bucket, readable by one-off tasks during cutover"
}
variable "db_instance_class" {
  type    = string
  default = "db.t4g.medium"
}
variable "redis_node_type" {
  type    = string
  default = "cache.t4g.small"
}
variable "api_count" {
  type    = number
  default = 2
}
variable "web_count" {
  type    = number
  default = 2
}
variable "worker_count" {
  type    = number
  default = 1
}
variable "alarm_email" {
  type    = string
  default = ""
}

variable "google_client_id" {
  type        = string
  default     = ""
  description = "Google Identity Services web client id for \"Sign in with Google\" (public, not a secret). Empty hides the button."
}
