# Flight Atlas

Flight Atlas (flightatlas.io) maps the direct flight routes between airports across the Americas, built from Wikipedia's
airline and destination tables. Live at [flightatlas.io](https://flightatlas.io).

![Flight Atlas logo](app/public/logo.svg)

## Architecture

| Part | Service | Folder |
| --- | --- | --- |
| Scraper | Python on ECS Fargate, run monthly by EventBridge | [`ecs/`](ecs/README.md) |
| Storage | S3: four JSON files per month | |
| API | API Gateway, Lambda | [`lambda/`](lambda/README.md) |
| Frontend | React, TypeScript, and OpenLayers on Cloudflare Pages | [`app/`](app/README.md) |
| Blog | Markdown articles, built into the site | [`content/blog/`](app/README.md#blog) |
| Infrastructure | Terraform: AWS resources and Cloudflare DNS records | [`infra/`](infra/README.md) |

How data moves:

1. The scraper reads Wikipedia and writes the month's `airports.json`, `airlines.json`, `routes.json` and `problems.json` to `s3://<bucket>/YYYY/MM/`, then rewrites the month list in `snapshots.json`.
2. The app calls `api.flightatlas.io`, where API Gateway invokes the Lambda.
3. The Lambda picks the snapshot and returns its file from S3. Cloudflare caches the response.
4. The app loads a month's airports and routes once and filters routes by airport or airline in the browser. To compare months, it loads both, and the new and lost routes the site's build confirmed (`/data/changes/<month>.json`).

An EventBridge rule starts the scraper as an ECS Fargate task on the first of each month. It can
also run locally with `make scrape`.

GitHub Actions runs on every push to `main`: it lints, tests, and builds the app and deploys it
to Cloudflare Pages; runs ruff and pytest for the Lambda and the scraper; builds both
container images, pushes them to ECR tagged with the commit SHA, and applies Terraform.
At 06:00 UTC on the 1st of each month, after the scrape, it also rebuilds and deploys the app alone,
so the static pages, sitemap and `llms.txt` pick up the new month without a push. After each deploy
it sends the URLs that changed to IndexNow. How the site is set up for search engines and AI
assistants, and what is configured in Cloudflare, Bing and Google, is in
[app/README.md](app/README.md#search-engines-and-ai-assistants).

## API

Interactive docs: [flightatlas.io/docs](https://flightatlas.io/docs). All endpoints are `GET` and return JSON. The data comes in monthly snapshots, listed by
`/available_months`. `/airports`, `/airlines`, `/routes`, and `/problems` take optional `year` and `month`
parameters to pick one:

- Neither: the newest snapshot.
- `year` and `month`: that snapshot, or `404` if it doesn't exist.
- `month` alone: that month's newest year, or the newest snapshot if that month has none.

Status codes:

- `200`: result in the body
- `400`: missing or invalid parameter
- `404`: unknown path, or no snapshot for the requested `year` and `month`
- `429`: rate limit exceeded. Back off and retry

Each IP may make 100 requests in 10 seconds; past that, Cloudflare blocks it for 10 seconds.
Responses for the newest snapshot are cached for an hour; a past snapshot named by `year` and
`month` never changes and is cached for a year. Cache them on your side too.

**Endpoint:** `https://api.flightatlas.io/airports`  

**Method:** GET  

**Response:**
```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "geometry": {
        "type": "Point",
        "coordinates": [-84.42806, 33.63667]
      },
      "properties": {
        "FAA": "ATL",
        "IATA": "ATL",
        "Name": "Hartsfield–Jackson Atlanta International Airport",
        "url": "https://en.wikipedia.org/wiki/Hartsfield–Jackson_Atlanta_International_Airport",
        "destinations": 247
      }
    },
    ...
  ]
}
```

**Endpoint:** `https://api.flightatlas.io/airlines`  

**Method:** GET  

**Response:**
```json
{
  "AA": "American Airlines",
  "DL": "Delta Air Lines",
  "UA": "United Airlines",
    ...
}
```

**Endpoint:** `https://api.flightatlas.io/available_months`  

**Method:** GET  

**Response:**
```json
[
  { "month": "10", "year": "2026" },
  ...
]
```

**Endpoint:** `https://api.flightatlas.io/routes`  

**Method:** GET  

**Parameters:**
- `airport`: IATA code of the origin airport (optional)
- `airline_code`: IATA code of the airline (optional)
- `year`, `month`: the snapshot (optional, see above)

The snapshot's routes as `[src_airport, dst_airport, [airline_codes]]`: the airlines the origin's
page lists to the destination. Each airport's page gives its own rows, so a route listed by only
one end has no row the other way. An airline code ends in `:s` for seasonal service, `:c` for
charter and `:sc` for seasonal charter, like `DL:s`. Filtered by `airport` and `airline_code`
when given. Airport coordinates are in `/airports`.

**Response:**
```json
[
  ["GSO", "PIE", ["G4"]],
  ["PIE", "GSO", ["G4"]],
  ["ATL", "ASE", ["DL:s", "UA"]],
  ...
]
```

## Getting started

Prerequisites: Node.js 22 or later, Python 3.14, Docker, Terraform 1.10 or later, and the AWS
CLI with credentials for the account.

Run the app against the live API:

```bash
git clone https://github.com/winstonhoyle/flight-atlas.git
cd flight-atlas
make app-start      # http://localhost:3000, against the live API
```

Check everything locally:

```bash
make app-check      # ESLint, Prettier, TypeScript, and the app's tests
make py-check       # ruff and pytest for the Lambda and the scraper
```

`requirements.txt` at the root pins pytest and ruff; `lambda/` and `ecs/` each have their own
runtime requirements.

## Deploying

Pushing to `main` deploys everything. To deploy the backend from a laptop, set up Terraform
as described in [infra/README.md](infra/README.md), then:

```bash
make containers          # build both images, tagged :local
make deploy-containers   # push them to ECR
```

```bash
make tf-init
make tf-plan
make tf-apply
```

The Lambda's image has to be in ECR before `tf-apply`. CI reads these GitHub secrets:

```bash
AWS_ACCESS_KEY_ID
AWS_SECRET_ACCESS_KEY
AWS_REGION
CLOUDFLARE_ACCOUNT_ID
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ZONE_IO_ID
```

## Contributing

Fork the repository, make your change on a branch, and open a pull request. `make app-check`
and `make py-check` match what CI runs.

## License

[Apache License 2.0](LICENSE).
