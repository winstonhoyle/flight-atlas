############################################################
# Cloudflare Pages: hosts the site. CI deploys it with wrangler, so Cloudflare's own builds are off
############################################################
data "cloudflare_zone" "flightatlas_io" {
  zone_id = var.cloudflare_zone_io_id
}

resource "cloudflare_pages_project" "flight_atlas" {
  account_id        = data.cloudflare_zone.flightatlas_io.account_id
  name              = "flight-atlas"
  production_branch = "main"

  source {
    type = "github"
    config {
      owner                         = "winstonhoyle"
      repo_name                     = "flight-atlas"
      production_branch             = "main"
      deployments_enabled           = false
      production_deployment_enabled = false
      preview_deployment_setting    = "none"
    }
  }

  # The build settings hold the Web Analytics tag, and replacing the project takes the site down.
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [build_config, deployment_configs]
  }
}

resource "cloudflare_pages_domain" "apex" {
  account_id   = data.cloudflare_zone.flightatlas_io.account_id
  project_name = cloudflare_pages_project.flight_atlas.name
  domain       = local.domain
}
