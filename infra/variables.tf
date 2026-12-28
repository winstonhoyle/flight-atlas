# ------------------------------
# General AWS Configuration
# ------------------------------
variable "region" {
  description = "AWS region for deployment"
  type        = string
  default     = "us-west-1"
}

variable "scraper_region" {
  description = "AWS region the monthly scraper runs in; the account can't run Fargate tasks in us-west-1"
  type        = string
  default     = "us-west-2"
}

# ------------------------------
# S3 Buckets
# ------------------------------
variable "routes_bucket_name" {
  description = "S3 bucket for flight routes data"
  type        = string
  default     = "bucket-flight-atlas-routes"
}

# ------------------------------
# Container images
# ------------------------------
variable "image_tag" {
  description = "Tag for the ECS and Lambda images (local for dev, git SHA on deploy)"
  type        = string
  default     = "local"
}

# ------------------------------
# API rate limiting
# ------------------------------
variable "lambda_account_concurrency" {
  description = "Account Lambda concurrency limit in this region; sets every API limit"
  type        = number
  default     = 40

  validation {
    condition     = var.lambda_account_concurrency >= 8
    error_message = "lambda_account_concurrency must be at least 8."
  }
}

# ------------------------------
# Alerts
# ------------------------------
variable "alert_email" {
  description = "Where API alarms and budget alerts go"
  type        = string
  default     = "hoylejwinston@gmail.com"
}

variable "monthly_budget_usd" {
  description = "Monthly AWS spend in USD; email at 80% actual and 100% forecast"
  type        = string
  default     = "10"
}

# ------------------------------
# Cloudflare Configuration
# ------------------------------
variable "cloudflare_api_token" {
  description = "Cloudflare API token with DNS:Edit & Zone:Read"
  type        = string
  sensitive   = true
}

variable "cloudflare_zone_io_id" {
  description = "Cloudflare Zone ID for flightatlas.io"
  type        = string
}
