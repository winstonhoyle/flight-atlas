############################################################
# HTTP API
############################################################
resource "aws_apigatewayv2_api" "flights_api" {
  name          = "flight-atlas"
  protocol_type = "HTTP"

  # Only the custom domain answers, so every request passes Cloudflare's rate limit.
  disable_execute_api_endpoint = true

  cors_configuration {
    allow_origins = ["*"]
    allow_methods = ["GET", "OPTIONS"]
    allow_headers = ["*"]
    max_age       = 3600
  }
}

resource "aws_apigatewayv2_integration" "flights_integration" {
  api_id                 = aws_apigatewayv2_api.flights_api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.flights_query_lambda.invoke_arn
  payload_format_version = "2.0"
}

locals {
  api_routes = ["GET /routes", "GET /airlines", "GET /airports", "GET /problems", "GET /available_months"]
}

resource "aws_apigatewayv2_route" "routes" {
  for_each = toset(local.api_routes)

  api_id    = aws_apigatewayv2_api.flights_api.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.flights_integration.id}"
}

# Rate plus burst equals the Lambda limit, so excess requests get 429 instead of 5xx.
locals {
  api_throttle_rate_limit  = floor(var.lambda_account_concurrency * 3 / 8)
  api_throttle_burst_limit = var.lambda_account_concurrency - local.api_throttle_rate_limit
}

# auto_deploy handles deployments; no explicit aws_apigatewayv2_deployment needed.
resource "aws_apigatewayv2_stage" "flights_stage" {
  api_id      = aws_apigatewayv2_api.flights_api.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_rate_limit  = local.api_throttle_rate_limit
    throttling_burst_limit = local.api_throttle_burst_limit
  }

  # Client IPs are in Cloudflare's logs, not these.
  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_access.arn
    format = jsonencode({
      requestId        = "$context.requestId"
      time             = "$context.requestTime"
      method           = "$context.httpMethod"
      path             = "$context.path"
      status           = "$context.status"
      latencyMs        = "$context.responseLatency"
      userAgent        = "$context.identity.userAgent"
      integrationError = "$context.integrationErrorMessage"
    })
  }
}

resource "aws_cloudwatch_log_group" "api_access" {
  name              = "/aws/apigateway/flight-atlas"
  retention_in_days = 30
}

resource "aws_apigatewayv2_domain_name" "api_domain" {
  domain_name = "api.flightatlas.io"

  domain_name_configuration {
    certificate_arn = aws_acm_certificate.api_cert.arn
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }

  depends_on = [aws_acm_certificate_validation.api_cert_validation]
}

resource "aws_apigatewayv2_api_mapping" "api_mapping" {
  api_id      = aws_apigatewayv2_api.flights_api.id
  domain_name = aws_apigatewayv2_domain_name.api_domain.id
  stage       = aws_apigatewayv2_stage.flights_stage.id
}

############################################################
# ACM certificate
############################################################
resource "aws_acm_certificate" "api_cert" {
  domain_name       = "api.flightatlas.io"
  validation_method = "DNS"
}

resource "aws_acm_certificate_validation" "api_cert_validation" {
  certificate_arn         = aws_acm_certificate.api_cert.arn
  validation_record_fqdns = [for record in aws_route53_record.api_cert_validation : record.fqdn]
}
