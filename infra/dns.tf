############################################################
# Route53 hosted zone & records
############################################################
resource "aws_route53_zone" "flightatlas_io" {
  name = "flightatlas.io"
}

resource "aws_route53_record" "api_cert_validation" {
  for_each = {
    for dvo in aws_acm_certificate.api_cert.domain_validation_options :
    dvo.domain_name => dvo
  }

  zone_id = aws_route53_zone.flightatlas_io.zone_id
  name    = each.value.resource_record_name
  type    = each.value.resource_record_type
  records = [each.value.resource_record_value]
  ttl     = 60
}

resource "aws_route53_record" "api_io" {
  zone_id = aws_route53_zone.flightatlas_io.zone_id
  name    = "api"
  type    = "A"

  alias {
    name                   = aws_apigatewayv2_domain_name.api_domain.domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.api_domain.domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }

  depends_on = [aws_route53_record.api_cert_validation]
}

############################################################
# Cloudflare DNS
############################################################
resource "cloudflare_record" "pages_custom_domain" {
  zone_id = var.cloudflare_zone_io_id
  name    = "www"
  content = "flight-atlas.pages.dev"
  type    = "CNAME"
  proxied = true
  ttl     = 1
}

resource "cloudflare_record" "api_custom_domain" {
  zone_id    = var.cloudflare_zone_io_id
  name       = "api"
  type       = "CNAME"
  content    = aws_apigatewayv2_domain_name.api_domain.domain_name_configuration[0].target_domain_name
  proxied    = true
  ttl        = 1
  depends_on = [aws_apigatewayv2_domain_name.api_domain, cloudflare_zone_settings_override.flightatlas_io]
}

# Proxied so the zone's HTTPS redirect and HSTS reach the apex. Imported from the dashboard-made record.
resource "cloudflare_record" "apex" {
  zone_id = var.cloudflare_zone_io_id
  name    = "@"
  type    = "CNAME"
  content = "flight-atlas.pages.dev"
  proxied = true
  ttl     = 1
}

# The domain sends no email; these tell receivers to reject anything claiming to be from it.
resource "cloudflare_record" "null_mx" {
  zone_id  = var.cloudflare_zone_io_id
  name     = "@"
  type     = "MX"
  content  = "."
  priority = 0
  ttl      = 3600
}

resource "cloudflare_record" "spf" {
  zone_id = var.cloudflare_zone_io_id
  name    = "@"
  type    = "TXT"
  content = "v=spf1 -all"
  ttl     = 3600
}

resource "cloudflare_record" "dmarc" {
  zone_id = var.cloudflare_zone_io_id
  name    = "_dmarc"
  type    = "TXT"
  content = "v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s"
  ttl     = 3600
}

# Proves to Google Search Console who owns the domain.
resource "cloudflare_record" "google_site_verification" {
  zone_id = var.cloudflare_zone_io_id
  name    = local.domain
  type    = "TXT"
  content = "\"google-site-verification=fGoCM4XXdbAZnZ7HNiSFC7DmssXRU75pbV4NlZXSa64\""
  ttl     = 3600
}

# ACM renews the API's certificate through this record.
resource "cloudflare_record" "api_cert_validation" {
  for_each = {
    for dvo in aws_acm_certificate.api_cert.domain_validation_options :
    dvo.domain_name => dvo
  }

  zone_id = var.cloudflare_zone_io_id
  name    = trimsuffix(each.value.resource_record_name, ".${local.domain}.")
  type    = each.value.resource_record_type
  content = trimsuffix(each.value.resource_record_value, ".")
  ttl     = 1
}

# Lets Amazon issue the API's certificate. Cloudflare adds its own authorities.
resource "cloudflare_record" "caa" {
  for_each = toset(["amazon.com", "amazonaws.com", "amazontrust.com", "awstrust.com"])

  zone_id = var.cloudflare_zone_io_id
  name    = local.domain
  type    = "CAA"
  ttl     = 1

  data {
    flags = "0"
    tag   = "issue"
    value = each.value
  }
}

resource "cloudflare_zone_dnssec" "flightatlas_io" {
  zone_id = var.cloudflare_zone_io_id
}
