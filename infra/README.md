# Infrastructure

Terraform for the AWS resources behind Flight Atlas and its Cloudflare DNS records. State is
in the `flightatlas-terraform-state` S3 bucket with S3 native locking.

## Layout

| File | Resources |
| --- | --- |
| `main.tf` | Terraform settings, S3 backend, AWS and Cloudflare providers |
| `variables.tf` | Input variables and defaults |
| `network.tf` | Looks up the default VPC and subnets the scraper task uses |
| `compute.tf` | ECR repository and lifecycle policy, ECS cluster and task, monthly schedule, the Lambda |
| `data.tf` | The S3 bucket the scraper writes and the Lambda reads |
| `api.tf` | API Gateway HTTP API, routes, throttling, access log, custom domain, ACM certificate |
| `dns.tf` | Route 53 zone and records, every Cloudflare DNS record, DNSSEC |
| `pages.tf` | The Cloudflare Pages project and its domain |
| `edge.tf` | Cloudflare SSL mode, `www` redirect, API rate limit, cache rules and Tiered Cache |
| `alerts.tf` | SNS email topic, API 5xx, Lambda error, Lambda throttle and scraper launch alarms, monthly budget |
| `iam.tf` | Roles and policies for ECS, the Lambda, and EventBridge |

CI deploys the app to Cloudflare Pages with wrangler, so the project's own GitHub builds are off.
`prevent_destroy` guards the project, because replacing it takes the site down. Cloudflare's bot and AI
crawler settings, Crawler Hints and Web Analytics are set in the dashboard
([app/README.md](../app/README.md) lists them).

## Prerequisites

- Terraform 1.10 or later (the S3 lockfile needs it; CI uses 1.13.3)
- The AWS CLI, signed in to the account, region `us-west-1`
- Docker, to build and push the images with the [root `Makefile`](../Makefile)
- A Cloudflare API token for the `flightatlas.io` zone with Zone Read and these Edit permissions: DNS, Zone Settings, Zone WAF, Cache Rules, and Single Redirect, plus Cloudflare Pages Edit on the account. CI uses the same token from the `CLOUDFLARE_API_TOKEN` secret

## Credentials

Terraform uses the default AWS credential chain:

```bash
aws configure                 # Access Key ID, Secret Access Key, region = us-west-1
aws sts get-caller-identity   # prints your account ID and ARN when authenticated
```

Use an IAM user or IAM Identity Center (`aws configure sso`, `aws sso login`, `AWS_PROFILE`)
instead of the root account. Cloudflare credentials go in Terraform variables.

## One-time setup

1. Create the state bucket if it doesn't exist:
   ```bash
   aws s3api create-bucket --bucket flightatlas-terraform-state \
     --region us-west-1 --create-bucket-configuration LocationConstraint=us-west-1
   aws s3api put-bucket-versioning --bucket flightatlas-terraform-state \
     --versioning-configuration Status=Enabled
   ```
2. Copy the variables file and fill in the Cloudflare values. `terraform.tfvars` is gitignored.
   ```bash
   cp terraform.tfvars.example terraform.tfvars
   ```
   ```hcl
   cloudflare_zone_io_id = "<flightatlas.io zone id>"
   cloudflare_api_token  = "<cloudflare api token>"
   ```
3. On a new account, create the ECR repository once so the first push has somewhere to go.
   Terraform manages it after that:
   ```bash
   aws ecr create-repository --repository-name flight-atlas
   ```

## Deploy

Both images live in the `flight-atlas` ECR repository, tagged `ecs-<tag>` and `lambda-<tag>`.
`image_tag` defaults to `local`; CI sets it to the commit SHA. The Lambda's image has to be in
ECR before `apply` creates or updates the function, so push first:

```bash
# from the repo root: build + push both images to flight-atlas
make containers deploy-containers

cd infra
terraform init
terraform plan     # review before applying
terraform apply
```

After the first deploy, `make deploy-containers` and `make tf-apply` are enough. Pin an image
with `-var image_tag=<git-sha>`.

The ECR lifecycle policy keeps the five newest `lambda-*` and `ecs-*` images.

## The scraper task

An EventBridge rule starts the task on the first of each month at 00:00 UTC. The cluster, task, rule
and launch alarm are in `scraper_region` (us-west-2), because the account can't run Fargate tasks in
us-west-1; everything else is in `region`. The log goes to the `/ecs/flights-scraper` CloudWatch
group in us-west-1 (kept 30 days). To run it by hand, see [ecs/README.md](../ecs/README.md#monthly-refresh).

## DNS

Cloudflare is authoritative for `flightatlas.io`. It holds the apex (Pages), `www`, `api`, and
the ACM validation record for `api`. `www` and `api` go through Cloudflare's proxy: `www`
redirects to the apex, and `api` reaches the API Gateway custom domain over HTTPS with SSL
mode Full (strict). The Route 53 zone in `dns.tf` has the same `api` and validation records
but answers no queries.

## Rate limiting and caching

Every API limit comes from `lambda_account_concurrency` (default 40), the account's Lambda limit in
the region, shared with the WMATA function:

- Cloudflare blocks an IP for 10 seconds after 40 requests in 10 seconds.
- API Gateway allows 15 requests per second with bursts of 25 and answers `429` above that. The two
  add up to 40, so a burst gets `429`s instead of `5xx`s from a throttled Lambda.

The default `execute-api` URL is disabled, so every request comes through `api.flightatlas.io`
and Cloudflare. Cloudflare caches responses for as long as their `Cache-Control` allows: an hour
for the newest snapshot, a year for a past one, and never for errors. Tiered Cache lets Cloudflare's locations share those copies.

API Gateway logs each request it gets (path, status, user agent) to `/aws/apigateway/flight-atlas`, kept 30 days.
Client IPs are only in Cloudflare.

## Alerts

Alarms and budget alerts go to `alert_email` (in `variables.tf`). After the first apply, AWS
emails a confirmation link for each of the two SNS subscriptions (one per region, as an alarm can only
notify its own); alarms arrive only once it's clicked.

- `flight-atlas-api-5xx`: 3 or more `5xx` responses in 5 minutes.
- `flight-atlas-lambda-errors`: the Lambda crashed, timed out, or couldn't start (a deleted image shows up here).
- `flight-atlas-lambda-throttles`: the concurrency limit was reached and Lambda turned requests away.
- `flight-atlas-scraper-launch`: EventBridge couldn't start the monthly scraper task (a blocked `RunTask` shows up here). It doesn't catch a task that starts and then fails; check the `/ecs/flights-scraper` log for that.
- `flight-atlas-monthly`: actual spend passes 80% of `monthly_budget_usd` (default 10), or the forecast passes 100%.

The API and Lambda alarms also email when they return to OK.

## Recovering a Lambda whose image was deleted

If the Lambda's image is deleted from ECR, the function goes `Inactive` and `apply` fails with
"cannot be updated as the provided Image ID cannot be found". Terraform changes the
configuration before the image, and AWS rejects configuration changes while the image is
missing. Point the function at a pushed image, then apply. The function's code and settings are
described in [lambda/README.md](../lambda/README.md).

```bash
aws lambda update-function-code --function-name flights-query-lambda \
  --image-uri <account>.dkr.ecr.us-west-1.amazonaws.com/flight-atlas:lambda-<tag>
aws lambda wait function-updated-v2 --function-name flights-query-lambda
make tf-apply IMAGE_TAG=<tag>
```

## Destroy

```bash
terraform destroy
```

Versioned S3 buckets need their object versions deleted first.
