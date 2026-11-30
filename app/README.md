# Flight Atlas app

The map at flightatlas.io: React, TypeScript, and OpenLayers, built with Vite. All data comes from
the Flight Atlas API, so a local run needs no backend.

## Prerequisites

- Node.js >= 22
- npm

## Run locally

From the repo root:

```bash
make app-start    # installs dependencies on first run, then starts Vite
```

Or from `app/`: `npm install && npm start`.

The app opens at http://localhost:3000 with live data from `https://api.flightatlas.io`. On a
WSL `/mnt/` path, Vite polls for file changes.

## Make targets

| Target             | What it does                                         |
| ------------------ | ---------------------------------------------------- |
| `make app-install` | `npm ci` (re-runs when `package-lock.json` changes)  |
| `make app-start`   | Dev server on port 3000                              |
| `make app-build`   | Sitemap, type-check, and production build to `dist/` |
| `make app-preview` | Build, then serve `dist/` locally                    |
| `make app-check`   | Lint, format check, type-check, and tests            |
| `make app-test`    | Tests only                                           |

If the page shows "504 Outdated Optimize Dep" after packages change, restart `make app-start`.

## Links

The URL holds the selection, so every view can be shared and reloaded:

| Path              | Shows                                  |
| ----------------- | -------------------------------------- |
| `/ATL`            | Routes from an airport                 |
| `/ATL/BOS`        | One route and the airlines that fly it |
| `/airline/DL`     | An airline's routes                    |
| `/ATL/airline/DL` | An airline's routes from one airport   |

Codes are case-insensitive. An unknown code opens the home map. The page title and canonical
link follow the selection, and Back/Forward step through it.

## Data source

The app loads a month's airports and routes once, then filters routes by airport or airline
in the browser; see [lambda/README.md](../lambda/README.md#request-flow). The API sends each
route as `[src, dst, [airline_codes]]`; `legsOf` in `src/services/api.ts` turns that into one
`[airline, src, dst]` row per airline, and a code's `:s`, `:c` or `:sc` marker becomes an optional
fourth item, the row's service. Requests go through `src/services/api.ts`, which reads `VITE_API_BASE` and falls back to
`https://api.flightatlas.io`. To point the app at a different API, create `.env.local`:

```
VITE_API_BASE=https://your-api-host
```

`.env.local` is gitignored. The endpoints are in the [API reference](../README.md#api).

## Comparing months

"Compare months" in the panel's Advanced section shows the routes that are new or lost between
two snapshot months. It needs no extra endpoint: the app fetches both months' `/routes`,
`/airports` and `/problems` and compares them in the browser.

- A route is an `[airline, src, dst]` row; the service item is ignored, so a route turning
  seasonal isn't a change. A row only in the later month is new; only in the earlier month,
  lost. An airline taking over a route counts as one of each.
- The map and the airport, destination and airline pickers then work on the changed routes
  only. The airline picker always lists the airlines on the routes the map draws.
- A problem in `problems.json` at either end of a changed route may explain the change: the
  earlier month's problems for new routes, the later month's for lost ones. The panel links
  to them once an airport or airline is picked.
- The pure parts are in `src/utils/routeChanges.ts` (`routeChanges`, `changedAirports`,
  `changeProblems`) and `src/utils/months.ts`, so another page or a future API endpoint can
  reuse them without React.

## Drawing the map

`src/components/atlas/mapLayers.ts` builds the three vector layers: airports, routes, and the
hovered routes. Hovering draws the highlight on its own small layer, so it doesn't restyle every
route. Seasonal, charter, and seasonal charter routes are dashed, and the legend and route panel
name them.

Layers draw on canvas by default. "Draw the map with your GPU" under Advanced switches the
airports and routes to OpenLayers' WebGL layers, and the choice is saved in `localStorage`
(`useRenderer`). It only appears where `canWebGL()` finds a WebGL context. Both paths read the
same destination bins and color tokens. The GPU styles are flat-style rules, and OpenLayers
draws each rule in turn, so the airport rules run from the fewest destinations to the most to
keep the busiest airports on top as they are on canvas. OpenLayers' expression language is
small (there's `clamp`, not `min`); `mapLayers.test.ts` compiles every GPU rule to catch
a bad expression.

## Layout

| Path                     | Contents                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `src/components/atlas/`  | The map page: map, airport tooltip, overlay panel, month controls, changed airports, route info, legend, welcome dialog   |
| `src/components/common/` | Domain-free pieces: `Button`, `Checkbox`, `IconButton`, `Combobox`, `SegmentedControl`, `Panel`, `Dialog`, `ExternalLink` |
| `src/icons/`             | Inline SVG icons                                                                                                          |
| `src/hooks/`             | Data hooks (airports and airlines, routes, months), the saved drawing choice, and the URL sync                            |
| `src/services/api.ts`    | API client; checks each response's shape                                                                                  |
| `src/styles/`            | `tokens.css` (every color, size, and space), base styles                                                                  |
| `src/utils/`             | Path parsing, destination bins, great-circle distance and arcs, month ordering, route changes, WebGL detection            |
| `src/types.ts`           | API response types                                                                                                        |
| `scripts/`               | `build-pages.js` and `pages.js`, run after every build                                                                    |

Each component is three files side by side: `Name.tsx`, `Name.module.css`, and `Name.test.tsx`
when it has tests. Colors, type, spacing, and component rules are in [DESIGN.md](../DESIGN.md).

After `vite build`, `scripts/build-pages.js` fetches the airports, airlines and routes from the
live API and writes the static site around the app:

| Output                                                           | Built by                                      | What it is                                                                                             |
| ---------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `dist/ATL.html`, `dist/airline/DL.html`                          | `airportPage`, `airlinePage`                  | One page per airport and airline, served at `/ATL` and `/airline/DL`                                   |
| `dist/about.html`                                                | `aboutPage`                                   | How the data is made, its coverage and limits                                                          |
| `dist/airports.html`, `dist/airlines.html`, `dist/rankings.html` | `directoryPage`                               | Every airport, every airline, and the top 100 airports by destinations and by airlines                 |
| `dist/changes/2026-12.html`, `dist/changes.html`                 | `changesPage`, `changesIndexPage`             | Routes added and dropped since the month before, one page per pair of snapshot months, and an index    |
| `dist/llms.txt`                                                  | `llmsTxt`                                     | What the site covers and its URL patterns, for AI assistants; same sentences as `/about` (`aboutText`) |
| `dist/sitemap.xml`, `dist/_redirects`, `dist/404.html`           | `sitemapXml`, `redirectRules`, `notFoundPage` | See below                                                                                              |

The footer of every page links the directories, the rankings and `/about`. Route changes come from
`routeChanges` in `src/utils/routeDiff.js`, the same function the app uses to compare months, so
they appear once a second month has been scraped. If the API is down, only the home, `/about` and
`/errors` pages are written.

An airport or airline page is a copy of `dist/index.html` with its own title, description,
canonical link, Open Graph tags and JSON-LD, plus an H1 and a one-line summary inside `#root`, so
search engines and link previews see real content before JavaScript runs. The app replaces `#root`
but keeps the `.about` section after it. `#root` is a `flow-root`, so the static H1's margin can't
shift the page when the app takes over.

The `.about` section asks the questions people search for: "Where can I fly nonstop from Tucson
(TUS)?", "Which airlines fly nonstop from …?", "Which airports have nonstop flights to …?" and, on
airline pages, "Where does Delta fly nonstop?". Each answer gives the counts, the busiest airlines
or airports and the data month from `/available_months`, then the list it summarizes. When there
is an earlier month, "What changed at … in …?" follows. The section ends with the five nearest
airports (`nearestAirports`, using `distanceMiles` from `src/utils/distance.js`, which the map also
uses) and the Wikipedia source. `questions` writes the HTML and `faq` writes the matching
`FAQPage` from the same strings.

The JSON-LD is a `@graph`: a `WebPage` with `dateModified` (the data month), the publisher and a
`BreadcrumbList`, then the `Airport` or `Airline`, an `ItemList` of its destinations or airports,
and the `FAQPage`. The home page's `WebSite` names the publisher and author; keep the copy in
`index.html` in step with `homePage`.

Titles are `Atlanta Airport (ATL): 248 Nonstop Destinations & Airlines` for airports (the airport
name when a city is missing) and `Delta Air Lines Routes & Destinations Map` for airlines, with
` | Flight Atlas` added only while the title stays within 60 characters. An airport outside the
Americas, or an airline most of whose routes touch one, is titled `… to the Americas`, because the
data only has its routes to and from the Americas; `inAmericas` is a longitude and latitude box
until airports carry a country. The wording lives in `src/i18n/pageText.js` (plain JS with a
`.d.ts`, like `translate.js`), which both the build and the app use: `selectionTitle` and
`selectionHeading` in `utils/selectionPath.ts` give the app's title and panel H1 the same text as
the static page's title and H1. Descriptions name the three airlines with the most destinations
and the data month.

The build also writes `dist/404.html` (a plain page with `noindex`). With that file present,
Cloudflare Pages answers unknown paths with a 404 instead of `index.html`. The app makes URLs with
no file of their own (`/ATL/DFW`, `/ATL/airline/DL`), so the build writes `dist/_redirects` from
`redirectRules` in `scripts/pages.js`. It rewrites those two shapes to `dist/app.html`, a copy of
the plain `index.html`. Rewriting to `/index.html` doesn't work: Pages redirects it to `/` and the
selection is lost. Earlier rules let `/assets/*`, `/airline/DL`, `/changes/2026-12` and each language's own
pages through, because the two-segment rules would otherwise catch them.

Route pages (`/TUS/DAL`, `routePage`) are written for the `ROUTE_PAGES` busiest routes by airline
count (`busiestRoutes`), in English only, each with its own static rule ahead of the two-segment
rewrite. `ROUTE_PAGES` is 0, so none are written yet; raise it as its own release. Pages allows
2,000 static rules, so past that every route needs a page and one dynamic rule instead. Their title
and H1 come from `routeTitle` and `routeHeading` in `src/i18n/pageText.js`, which the app uses for
`/TUS/DAL` too.

To test these files before a deploy, run `npm run build`, then `npx wrangler@4 pages dev dist`
(the same routing as Pages). `/XYZ` and `/a/b/c` should be 404; `/ATL/DFW`, `/airline/W8`,
`/ATL`, `/docs` and `/errors` should be 200 with no redirect, and `/ATL/DFW` should keep its URL.
Also request a built file, such as `/assets/index-….js`: it must come back as `application/javascript`,
not `text/html`. The `/assets/*` rule in `_redirects` is what keeps the two-segment rules from
answering it with the app, which leaves the map blank.

## Search engines and AI assistants

The site is built to be found in search and quoted by AI assistants, and later to carry booking
links. What runs by itself:

| What                                                                        | Where                                                          | When                     |
| --------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------ |
| Static pages, `sitemap.xml`, `llms.txt`                                     | `scripts/build-pages.js`                                       | Every build              |
| IndexNow submission of every sitemap URL (Bing, Yandex, Naver, Seznam, Yep) | `scripts/indexnow.js`, the CI step after the Cloudflare deploy | Every deploy from `main` |
| Rebuild with the new month's data                                           | The `schedule` in `.github/workflows/build-and-deploy.yml`     | 06:00 UTC on the 1st     |
| `X-Robots-Tag: noindex` on the API's JSON                                   | `lambda/flight_atlas_api/responses.py`                         | Every API response       |

IndexNow sends up to 10,000 URLs a request and reads the sitemap, so new page types are submitted
once they are in it. The build writes `dist/<INDEXNOW_KEY>.txt`; IndexNow reads that file to confirm
the site sent the URLs. The key is public by design and only allows submitting flightatlas.io URLs.
A failed submission logs a warning and doesn't fail the deploy. Google doesn't use IndexNow and
reads the sitemap instead.

Set outside the repo, in dashboards:

- Cloudflare, AI Crawl Control: search crawlers and agents are allowed. Training crawlers
  (GPTBot, Amazonbot, Meta-ExternalAgent, and possibly PerplexityBot) are blocked by the
  "Training" policy, which overrides the per-crawler switches. Bytespider is kept blocked.
- Cloudflare, Crawler Hints: on. It mostly reports static files, which is why IndexNow also runs
  from CI.
- Google Search Console and Bing Webmaster Tools both have the sitemap. Bing's AI Performance
  report shows citations in Copilot answers.

Rules to keep:

- Don't block crawlers from `api.flightatlas.io` with `robots.txt`; the pages need the API to render.
- Keep the page wording in `src/i18n/pageText.js`, so the static pages and the app agree.
- Release page types that add many URLs in batches: raise `MIN_INDEXED_DESTINATIONS` (3, to go to
  1. and `ROUTE_PAGES` (0, to go to 1000) in `scripts/pages.js` one at a time, three to four weeks
     apart, and check Search Console's "Crawled, currently not indexed" count after each.
- Booking or affiliate links, when added, take `rel="sponsored"`, the site says it earns a
  commission, and the route data stays the main content of the page.

## Languages

The site is in English, Latin American Spanish, Canadian French, and Brazilian Portuguese. English
has no prefix; the others live under `/es/`, `/fr/`, and `/pt/`. The language is in the URL because
search engines index URLs, and on static hosting only a path gives each language its own file.
Each page declares its other languages with `hreflang` (`es-419`, `fr-CA`, `pt-BR`, and
`x-default` for English), in its head and in `sitemap.xml`. The head also has a
`content-language` tag, which Bing reads, and `og:locale` tags for link previews.

| Where                     | What                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| `src/i18n/translate.js`   | The languages, their tags, `translator()`, and the path helpers. Shared with `scripts/`               |
| `src/i18n/locales/*.json` | One catalog per language: the English text maps to its translation, or to `[one, other]` for a plural |
| `scripts/i18n.js`         | Finds the messages in the source and checks the catalogs                                              |

Write a message in code as `t("Back to the map")`, or `tn("{n} airport", "{n} airports", n)` for a
count, with `const { t, tn } = useI18n()` in a component. Make each sentence one message with
`{placeholders}`, never several pieces glued together, so a language can reorder it. A link inside
a sentence uses `rich()` from `src/i18n/rich.tsx`. Airport, airline, and city names are not
translated, and neither are the problem messages the scraper writes. In headings and answers, translated pages name
an airport by its city ("Aeropuerto de Reno", from `airportName` in `src/i18n/pageText.js`) rather
than by its English Wikipedia name.

```bash
npm run i18n   # adds new messages to every catalog, empty
npm run lint   # fails on a missing, empty, stale, or mismatched translation
```

To add a language, add it to `LOCALES`, `LOCALE_NAMES`, and `LOCALE_TAGS` in `translate.js`, to
`Locale` in `translate.d.ts`, and to `CATALOGS` in `I18nProvider.tsx`. Then run `npm run i18n` and
translate the new catalog. The build writes its pages, sitemap entries, and rewrite rules.

`/docs` (`public/docs.html`: Swagger UI under a static introduction and a `Dataset` entry) and
the 404 page stay in English. `/errors` is written in every language but indexed only in
English, the language Wikipedia editors search in. Every page's `og:image:alt` describes the one
shared social image.

## Selecting airports and airlines

The URL is the selection: `/ATL`, `/airline/DL`, `/ATL/airline/DL`, `/ATL/BOS`. With an airline
chosen, the origin list and map clicks offer only the airports it flies from (`airlineSources` in
`hooks/useRoutes.ts`), and clicking one goes to `/ATL/airline/DL`. A destination is chosen from
that airport's routes on the airline. When a URL names an airline the airport doesn't fly, or a
destination with no route from it, `resolve` in `MapComponent.tsx` drops that part. Choosing a new
origin keeps the airline. A destination URL (`/ATL/BOS`) has no airline, so reloading it loses one.

## Tests

Vitest with Testing Library in jsdom covers the API client, path parsing, destination bins,
distance, great-circle arcs, route filtering, month ordering, route changes between months, and
the checkbox, combobox, segmented control, dialog, link, legend, overlay panel, changed airports,
and route info components, plus the canvas and GPU layer styles, the choice between them, and the
box around a set of routes. The map component itself has no automated tests, and jsdom has no
GPU, so check drawing by eye in both modes.
