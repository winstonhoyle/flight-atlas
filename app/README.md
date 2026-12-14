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
| `make stories`     | Prints the numbers behind a month's route changes    |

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

A link can also name its months:

| Query                                | Shows                                                |
| ------------------------------------ | ---------------------------------------------------- |
| `?from=2026-11&to=2026-12&show=lost` | The routes lost between two months (or `show=added`) |
| `?month=2026-11`                     | One month, even once it isn't the newest             |

With neither, the newest month is shown. A query stays through selection changes until the reader
changes the month. `&unreadable=1` adds
the unreadable routes to a comparison. A malformed one is ignored, and a month with no data gives the newest month and
a notice. The canonical link and the sitemap have the path alone. `src/utils/monthLinks.js` reads
and writes the query, `useMonthView` holds the months, and `useSelectionUrl` keeps the URL in step
and waits for the linked months' data before checking the selection.

## Data source

The app loads a month's airports and routes once, then filters routes by airport or airline
in the browser; see [lambda/README.md](../lambda/README.md#request-flow). The API sends each
route as `[src, dst, [airline_codes]]`; `legsOf` in `src/utils/routeRows.js` turns that into one
`[airline, src, dst]` row per airline, and a code's `:s`, `:c` or `:sc` marker becomes an optional
fourth item, the row's service. Requests go through `src/services/api.ts`, which reads `VITE_API_BASE` and falls back to
`https://api.flightatlas.io`. To point the app at a different API, create `.env.local`:

```
VITE_API_BASE=https://your-api-host
```

`.env.local` is gitignored. The endpoints are in the [API reference](../README.md#api).

## Comparing months

"Compare months" in the panel's Advanced section shows the routes that are new or lost between
two snapshot months. It needs no extra endpoint: the app fetches both months' data from the API and
the confirmed changes from `/data/changes/<month>.json`, which the build writes.

The build counts changes with `monthlyChanges` in `src/utils/routeDiff.js`, and the app reads the result.
Each airline and pair of airports is listed or unlisted, carried from month to month:

- Once every page of its two airports agrees, a change is reported as new or lost. While they
  disagree it is waiting: not counted, but listed on `/changes/<month>` with the page that has it.
- "Every page" leaves out an airport that has never listed a route, such as one the scraper doesn't
  read (the scraper writes its return leg) or one whose page has no destinations table.
- A route is lost only when it was dropped, never because something couldn't be read. If it was
  listed before and nobody lists it now, but a page couldn't be read (`isUnreadPage`) or a new
  problem with an airline or a destination may hide it (`skippedAt`), it is unreadable: not
  counted, but listed on `/changes/<month>` with a link to the problem on `/errors`.
- A route one page lists in the first month is unknown, and what it becomes next isn't reported.
- A second airline on a pair is a new route, and an airline taking over a route is one of each. A
  route turning seasonal isn't a change. A route is labeled seasonal if either page says so.

"Hide unreadable routes", under the New routes / Lost routes buttons, appears only when there are
some. It is on by default, so the counts are real changes. Turning it off adds the routes a problem
may hide: for lost routes, the later month can't be read; for new ones, the earlier month couldn't
be. `/errors` lists the problems themselves.

Two known limits, both accepted:

- A route can show as gained when an airline's broken link, or a destination's page, is fixed on
  Wikipedia, even if it was flown all along. Unread airport pages don't cause this.
- A route really dropped stays unreadable while a new airline or destination problem that may hide
  it lasts on that airport's page.

`combineChanges` joins the files of months that aren't neighbors, so a route gained then lost is
neither. If a file is missing, as in local development, the app uses `rawChanges`, the
comparison of two months alone, and the panel says the counts are unconfirmed.

- The map and the airport, destination and airline pickers then work on the changed routes
  only. The airline picker always lists the airlines on the routes the map draws.
- Once an airport or airline is picked, the panel links to the problems in `problems.json` at
  either end of its changed routes: the earlier month's for new routes, the later month's for lost
  ones. It says they may explain the changes only while the counts are unconfirmed.
- The pure parts are in `src/utils/routeDiff.js` (the counts), `src/utils/routeChanges.ts`
  (`changedAirports`, `changeProblems`) and `src/utils/months.ts`, so another page can reuse them
  without React. Modules the build needs too are plain `.js` with a `.d.ts` beside them.

## Analyzing a month

```bash
make stories                                # the two newest months
make stories FROM=2026-11 TO=2026-12 CSV=1  # for a spreadsheet
make stories LEADS=F9                       # adds Wikipedia edits to check
```

`scripts/stories.js` prints and writes nothing. It lists every airline and airport with its confirmed
pairs added and lost (year-round apart from seasonal or charter) and its pairs the month before,
from `rankChanges` in `scripts/rankChanges.js`. Beside them, for judging how far to trust a row:

- **Raw:** the count from the two months alone, before the change rule.
- **On a new problem:** changed pairs, raw or confirmed, at an airport with a problem the earlier
  month didn't have (`newProblems`; one-sided routes don't count).
- **Waiting:** pairs the two pages disagree on, and the longest any has waited. They are listed at
  the end with the page that lists each.

It also lists airlines and airports new to or gone from the data, and the lost pairs no airline is
listed on any more. Nothing is filtered or marked as large.

`LEADS` takes an airline or airport code. It asks Wikipedia, one request at a time with the scraper's
User-Agent, for the last edit of each page that code's changed or waiting routes touch, and prints
the edit summaries between the two months that mention it, plus every one on an airport's own page.
They are leads, not proof.

## Blog

Articles are Markdown files in `content/blog/<year>/<month>/`, at the repo root, by the month they
are published. The file name is the URL: `content/blog/2026/12/norse-routes.md` is `/blog/norse-routes`,
and an article with `lang: pt` is at `/pt/blog/<slug>`. Write a slug in the article's own language.

```markdown
---
title: Norse Atlantic's routes, and who still flies them
description: One or two sentences, shown under the title and used as the meta description.
date: 2026-12-01
updated: 2026-12-01
author: Winston Hoyle
draft: true
airlines: [N0, BA]
airports: [JFK, LGW]
sources:
  - https://flynorse.com/
---

Article text. Headings start at ##.

Table: The caption of the table below

| Route   | Airlines |
| ------- | -------: |
| JFK–LGW |        0 |
```

- `title`, `description`, `date` and `author` are required. A list is `[A, B]` or `- A` lines.
- `lang` is `en` (the default), `es`, `fr` or `pt`. Each language has its own `/blog` index, feed and
  nav link once it has an article, and no other language lists its articles. A language without
  articles has no blog and nothing links to one. English titles are put in title case; the others keep
  sentence case. Map blocks and the page's own text follow the article's language.
- `translation_of: <english slug>` makes an article a translation. The two link each other with
  hreflang, and the English one is `x-default`. It must name an English article, and an article can
  have one translation per language. An article without it, in any language, is an original with no
  alternates. A draft translation stays out of its published article's alternates.
- The airlines and airports an article names link to it from their pages in its language, as "In the
  news". That language's home page links its latest three, and every page's footer links its `/blog`. Both are below the map, so the
  welcome dialog links it too (`blogHref`): the build sets `data-blog` on `#root` to the language's blog, or English's when it has none.
- `sources` are airline websites only, never news or trade press. An article with none cites only our
  data.
- A heading that ends in "?" and the paragraph after it become a `FAQPage` entry, so open with a
  short answer that can be quoted on its own.
- Link every route with the month that shows it: a new one the month it appeared
  (`/BDA/BTV?month=2026-12`), a lost one the last month it was listed (`/JFK/LGW?month=2026-11`). Use
  `?from=…&to=…&show=…` only for everything an airline or airport added or lost. The
  build checks that each link within the site shows something in the data for its months, and that a
  published article links to no draft (`isLive`). It can't check them with the API down.
- Tables can be sorted by their headers: the build copies `scripts/sortTables.js` to
  `dist/sort-tables.js`, which only article pages load.
- Raw HTML is shown as text. Images and links that aren't `http(s)` are errors. A table needs its
  `Table:` line.

A mistake in any file, drafts included, fails the build and names the file. So does an unknown field,
because a typo such as `drafts: true` would publish the article. Airline and airport codes are
checked against every snapshot, unless the API is down.

A draft isn't written to `dist/` or linked anywhere. To see drafts locally:

```bash
DRAFTS=1 make app-build                     # from the repo root
cd app && npx wrangler@4 pages dev dist     # open http://localhost:8788/blog
```

To see it on a phone, start wrangler with `--ip 0.0.0.0`. On WSL, Windows must also forward the port;
the browser's device toolbar at 320px and 390px is the quicker check. Nothing but a table's or map's
box may scroll sideways.

They are marked as drafts, have `noindex` and stay out of the feed and the sitemap. CI doesn't set
`DRAFTS`, and a build with both `DRAFTS` and `REQUIRE_DATA` fails. To publish, set `date` to today,
delete `draft: true` and push. With no articles there is no `/blog` and nothing links to it.

An article has its own canonical link, `og:type` `article` with its dates, a `BlogPosting` (with the
airlines and airports it is about, and its sources) and a breadcrumb. Its sitemap `lastmod` is
`updated`, and `/blog`'s the latest of them; other pages keep the data month. `llms.txt` lists every
article, in every language. The sitemap lists each page once from its first language, with the
paths of its other languages (`routes`, used where a translation's slug differs).

`news-sitemap.xml` has the articles whose `date` is the day of the build or the two days before, which is all
Google News reads, so set `date` to the day you publish. Between articles it is empty; Search Console may warn
about that, and it is harmless.

`scripts/blog.js` reads the files (`loadBlog`), links translations (`translations`), and renders the
Markdown with `marked`, a build-only dependency. Links to `/es/…`, `/fr/…` and `/pt/…` pages are
checked like English ones. `scripts/mapBlock.js` writes a map block and `scripts/mapSvg.js` draws it. The page, index and feed are in `scripts/pages.js`. Style rules are in
[DESIGN.md](../DESIGN.md#articles).

### Maps in articles

A `map` block draws routes as an SVG, with no JavaScript or tiles, and lists the same routes under it, behind
a "Show the N routes" toggle (a `<details>`, so it needs no JavaScript):

````markdown
```map
show: lost
airline: N0
from: 2026-11
to: 2026-12
caption: Lost Norse Atlantic routes
```
````

| Field                           | Value                                                                  |
| ------------------------------- | ---------------------------------------------------------------------- |
| `show`                          | `added` or `lost` (confirmed changes only), or `current` for one month |
| `airline`, `airport` or `route` | One of them: `F9`, `MSP` or `JFK-LGW` (either direction)               |
| `from`, `to`                    | Snapshot months. `current` has only `to`                               |
| `caption`                       | What the map shows. It is also the map's name for screen readers       |

- The build adds the dash's meaning, the months, the Wikipedia source and a link to the live map to the
  caption, and the links, "Seasonal" or "Charter" and, for lost routes, who is still listed to the list. Put the block
  at the end of a section: between a question heading and its answer, it would break the `FAQPage` entry.
- A pair of airports is dashed when every airline shown on it is seasonal or charter.
- An airport without coordinates is listed but not drawn, with a warning. Those whose own page lists no
  routes are drawn from their `airports.json` record, though they have no page.
- An unknown code, a month that isn't in the data, or no matching routes fails the build and names the
  file. On the scheduled run (`GITHUB_EVENT_NAME` is `schedule`) that map and its list are left out with a
  warning instead, as every map is when the API is down.
- Keep maps small: Frontier's 42 lost routes make a 28 KB SVG, but all of Delta's routes make 137 KB and
  a list of hundreds.

`scripts/land.json` is the land and the country borders, from
[Natural Earth](https://www.naturalearthdata.com/) 1:50m (public domain), simplified to 0.04°
(Douglas–Peucker). `land` has the land without Antarctica and the larger lakes (`scalerank` 0 and 1), which
are holes because the map fills with `evenodd`. `borders` has the `International boundary` lines only, not
country shapes; disputed lines are left out. Each is `[lng, lat, lng, lat, …]` in hundredths of a degree.
Only the build reads the file, and a page carries only the part its map shows.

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

| Path                     | Contents                                                                                                                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/atlas/`  | The map page: map, airport tooltip, overlay panel, month controls, changed airports, route info, legend, welcome dialog                                                                  |
| `src/components/common/` | Domain-free pieces: `Button`, `Checkbox`, `IconButton`, `Combobox`, `SegmentedControl`, `Panel`, `Dialog`, `ExternalLink`                                                                |
| `src/icons/`             | Inline SVG icons                                                                                                                                                                         |
| `src/hooks/`             | Data hooks (airports and airlines, routes, months), the saved drawing choice, the months shown, confirmed changes, and the URL sync                                                      |
| `src/services/api.ts`    | API client; checks each response's shape                                                                                                                                                 |
| `src/styles/`            | `tokens.css` (every color, size, and space), base styles                                                                                                                                 |
| `src/utils/`             | Path parsing, destination bins, great-circle distance and arcs, month ordering and links, route rows and changes, WebGL detection                                                        |
| `src/types.ts`           | API response types                                                                                                                                                                       |
| `scripts/`               | `build-pages.js`, `data.js`, `blog.js`, `mapBlock.js`, `mapSvg.js` and `pages.js`, run after every build; `rankChanges.js` and `stories.js`, the numbers behind a month (`make stories`) |

Each component is three files side by side: `Name.tsx`, `Name.module.css`, and `Name.test.tsx`
when it has tests. Colors, type, spacing, and component rules are in [DESIGN.md](../DESIGN.md).

After `vite build`, `scripts/data.js` fetches every month's airports, airlines, routes and problems
from the live API, and `scripts/build-pages.js` writes the static site around the app:

| Output                                                           | Built by                                     | What it is                                                                                                                                                           |
| ---------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dist/ATL.html`, `dist/airline/DL.html`                          | `airportPage`, `airlinePage`                 | One page per airport and airline, served at `/ATL` and `/airline/DL`                                                                                                 |
| `dist/airline/N0.html`, `dist/TFN.html`                          | `departedAirlinePage`, `departedAirportPage` | What an earlier month has and the newest doesn't: its last month and routes. `data-month` on `#root` opens the app on that month                                     |
| `dist/data/changes/2026-12.json`                                 | `monthlyChanges`                             | The month's `added`, `lost`, `waiting` and `unreadable` routes; the map shows all but `waiting`. Pages revalidates it on every request, since a re-scrape changes it |
| `dist/about.html`                                                | `aboutPage`                                  | How the data is made, its coverage and limits                                                                                                                        |
| `dist/airports.html`, `dist/airlines.html`, `dist/rankings.html` | `directoryPage`                              | Every airport, every airline, and the top 100 airports by destinations and by airlines                                                                               |
| `dist/changes/2026-12.html`, `dist/changes.html`                 | `changesPage`, `changesIndexPage`            | Routes added and dropped since the month before, one page per pair of snapshot months, and an index                                                                  |
| `dist/blog/<slug>.html`, `dist/blog.html`, `dist/blog/rss.xml`   | `articlePage`, `blogPage`, `rssXml`          | The articles in `content/blog`, their index and their feed, per language (`dist/pt/blog/…`). See [Blog](#blog)                                                       |
| `dist/llms.txt`                                                  | `llmsTxt`                                    | What the site covers and its URL patterns, for AI assistants; same sentences as `/about` (`aboutText`)                                                               |
| `dist/sitemap.xml`, `dist/news-sitemap.xml`, `dist/404.html`     | `sitemapXml`, `newsXml`, `notFoundPage`      | See below                                                                                                                                                            |

The footer of every page (`siteFooter`) links the directories, the rankings, `/about` and the page's other
languages, and every page but the map's has the site's bar (`siteHeader`). Route changes come from
`monthlyChanges` (see [Comparing months](#comparing-months)), so they appear once a second month has
been scraped. They are rebuilt from every snapshot, so never delete one.

Each build requests four files per snapshot month, one month at a time, with a `build` parameter that gets
around Cloudflare's cache, and tries each request up to four times. If one still fails, only the home, `/about` and `/errors` pages are written. CI sets
`REQUIRE_DATA`, which fails the build instead, so the last deployment stays up.

An airport or airline page is a copy of `dist/index.html` with its own title, description,
canonical link, Open Graph tags and JSON-LD, plus an H1 and a one-line summary inside `#root`, so
search engines and link previews see real content before JavaScript runs. The app replaces `#root`
but keeps the `.about` section after it, `takePageText` (`src/utils/pageText.ts`) moves it into a closed dialog (`ListDialog`), so the map is the whole
page and nothing scrolls. "List view" in the panel opens it, or loads the selected airport's or airline's page
with it open (`/ATL#list`). Without JavaScript the text stays in the page. The
dialog leaves out the footer and the articles, which stay in the HTML; the welcome dialog links the same pages. Don't remove it: it
is what search engines and AI assistants read. `#root` is a `flow-root`, so the static H1's margin can't
shift the page when the app takes over.

The `.about` section asks the questions people search for: "Where can I fly nonstop from Tucson
(TUS)?", "Which airlines fly nonstop from …?", "Which airports have nonstop flights to …?" and, on
airline pages, "Where does Delta fly nonstop?". Each answer gives the counts, the busiest airlines
or airports and the data month from `/available_months`, then the list it summarizes. When there
is an earlier month, "What changed at … in …?" follows. The section ends with the five nearest
airports (`nearestAirports`, using `distanceMiles` from `src/utils/geo.js`, which the map also
uses) and the Wikipedia source. `questions` writes the HTML and `faq` writes the matching
`FAQPage` from the same strings.

The JSON-LD is a `@graph`: a `WebPage` with `dateModified` (the data month), the publisher and a
`BreadcrumbList`, then the `Airport` or `Airline`, an `ItemList` of its destinations or airports,
and the `FAQPage`. The home page's `WebSite` names the publisher and author; keep the copy in
`index.html` in step with `homePage`.

Titles are `Atlanta Airport (ATL): 248 Nonstop Destinations & Airlines` for airports and
`Delta Air Lines Routes & Destinations Map` for airlines, with ` | Flight Atlas` added only while
the title stays within 60 characters. An airport outside the Americas, or an airline most of whose
routes touch one, is titled `… to the Americas`, because the data only has its routes to and from
the Americas; `inAmericas` is a longitude and latitude box. The wording lives in `src/i18n/pageText.js` (plain JS with a
`.d.ts`, like `translate.js`), which both the build and the app use: `selectionTitle` and
`selectionHeading` in `utils/selectionPath.ts` give the app's title and panel H1 the same text as
the static page's title and H1.

People search for a city or for its airport's own name, so `cityAndName` in `pageText.js` joins the
two: `Bogotá El Dorado Airport (BOG)`. A name that starts with the city is used as it is (`Toronto
Pearson`). The city stands alone when the name has it further in (Hartsfield–Jackson Atlanta) or
when the result is over 36 characters (Puerto Vallarta). An airport with
no city uses its Wikipedia name. Titles in every language and the translated headings and answers
use it; to correct a city, edit the scraper's
[`airport_cities.json`](../ecs/README.md#airport-cities).

Descriptions name the three airlines with the most destinations and the data month (`dated` in
`scripts/pages.js` adds the month to any description).

Airport and airline pages are in search results in English, Spanish and Portuguese
(`INDEXED_LOCALES`). The French ones are built and linked like the rest, with `noindex`, and stay out
of the sitemap and the other languages' `hreflang` links. In every language an airport needs at least
`MIN_INDEXED_DESTINATIONS` (3) destinations to be indexed.

Every indexed page's description should be at least `MIN_DESCRIPTION` (110) characters long. The
build lists the pages under it in every language (`shortDescriptions`), as a warning for now. A test
in `pages.test.js` keeps the site-wide pages over it. Airport and airline pages with a single
airline are still short.

The build also writes `dist/404.html` (a plain page with `noindex`). With that file present,
Cloudflare Pages answers unknown paths with a 404 instead of `index.html`.

A path with no file of its own goes to `functions/_middleware.js`, which sits at the repo root so
that `wrangler pages deploy` finds it. Built files are served unchanged. For a path with no file,
the middleware checks that it's a map URL and that every airport and airline it names has a page.
If so, it either redirects (301) to the URL's canonical spelling, such as `/es/yvr` to `/es/YVR` or
a renamed airport (`RENAMED_AIRPORTS`, `/PBI` to `/DJT`), or serves `dist/app.html` at map URLs like
`/ATL/DFW` and `/ATL/airline/DL`. Everything else, such as `/backup/backup.zip` or `/ATL/XYZ`, gets
the 404 page. `dist/app.html` is a copy of the plain `index.html`; serving `/index.html` instead
doesn't work, because Pages redirects it to `/` and the selection is lost.

The middleware reads URLs with `canonicalPath`, `isAppOnly` and `namedPages` from
`src/utils/selectionUrl.ts`, the parser the app uses. Built files come first, so `/app`, `/about`
and any new page need no rule. `public/_routes.json` keeps `/assets/*` from running the Function.

Route pages (`/TUS/DAL`, `routePage`) are written for the `ROUTE_PAGES` busiest routes by airline
count (`busiestRoutes`), in English only. They're plain files, so the middleware serves them without
rules or limits. `ROUTE_PAGES` is 0, so none are written yet; raise it as its own release. Their
title and H1 come from `routeTitle` and `routeHeading` in `src/i18n/pageText.js`, which the app uses
for `/TUS/DAL` too.

To test routing before a deploy, run `npm run build`, then `npx wrangler@4 pages dev app/dist` from
the repo root so the middleware runs. `/ATL/DFW`, `/es/ATL/airline/DL`, `/airline/W8`, `/ATL`,
`/app`, `/docs` and `/errors` should return 200 and keep their URL, and a built file such as
`/assets/index-….js` should come back as `application/javascript`. `/yvr/lax` should redirect to
`/YVR/LAX` and `/PBI` to `/DJT`. `/XYZ`, `/a/b/c`, `/foo/bar` and `/backup/backup.zip` should
return 404. On a Windows drive, `/atl` returns 200 because the file lookup ignores case; Cloudflare
doesn't, so check the lowercase redirect on the live site.

## Search engines and AI assistants

The site is built to be found in search and quoted by AI assistants, and later to carry booking
links. What runs by itself:

| What                                                                       | Where                                                          | When                     |
| -------------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------ |
| Static pages, `sitemap.xml`, `news-sitemap.xml`, `llms.txt`                | `scripts/build-pages.js`                                       | Every build              |
| IndexNow submission of the changed URLs (Bing, Yandex, Naver, Seznam, Yep) | `scripts/indexnow.js`, the CI step after the Cloudflare deploy | Every deploy from `main` |
| Rebuild with the new month's data                                          | The `schedule` in `.github/workflows/build-and-deploy.yml`     | 06:00 UTC on the 1st     |
| `X-Robots-Tag: noindex` on the API's JSON                                  | `lambda/flight_atlas_api/responses.py`                         | Every API response       |

Before deploying, CI saves the live sitemap, and `indexnow.js` sends the URLs that are new or whose
`lastmod` moved, up to 10,000 a request. If the live sitemap can't be read, it sends them all. An
article's `lastmod` is `updated`, `/blog`'s is its latest article's, and a data page's is the data
month, so a new month sends every data page. A re-scrape within a month changes no `lastmod` and
sends nothing; nor does a rewording without a new `updated`. The build writes `dist/<INDEXNOW_KEY>.txt`; IndexNow reads that file to confirm
the site sent the URLs. The key is public by design and only allows submitting flightatlas.io URLs.
A failed submission logs a warning and doesn't fail the deploy. Google doesn't use IndexNow and
reads the sitemap instead.

Set outside the repo, in dashboards:

- Cloudflare, Security > Settings > AI Crawler and Agent access policies: Search, Agent and Training
  are allowed. The Training policy also covers PerplexityBot, which finds pages for Perplexity's answers.
- Cloudflare, AI Labyrinth and Bot fight mode: off. AI Labyrinth adds hidden links to the pages that
  crawlers get, and Bot fight mode can challenge crawlers.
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
an airport by its city, with its own name when that differs ("Aeropuerto de Reno", "Aeropuerto de
Bogotá El Dorado", from `airportName` in `src/i18n/pageText.js`), rather than by its full English
Wikipedia name. An airport with no city keeps its English name, so
`translator()` turns a French `l'{place}` into `le {place}` when the name starts with a consonant
("le Zurich Airport").

```bash
npm run i18n   # adds new messages to every catalog, empty
npm run lint   # fails on a missing, empty, stale, or mismatched translation
```

To add a language, add it to `LOCALES`, `LOCALE_NAMES`, and `LOCALE_TAGS` in `translate.js`, to
`Locale` in `translate.d.ts`, and to `CATALOGS` in `I18nProvider.tsx`. Then run `npm run i18n` and
translate the new catalog. The build writes its pages, sitemap entries, and rewrite rules.

A language's blog has only the articles written in it (see [Blog](#blog)).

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
distance, great-circle arcs, route filtering, month ordering, month links and Back/Forward, the
change rule, the confirmed-change files, the blog (front matter, Markdown, pages and feed), the
ranking of a month's changes and `make stories`, and
the checkbox, combobox, segmented control, dialog, link, legend, overlay panel, changed airports,
and route info components, plus the canvas and GPU layer styles, the choice between them, and the
box around a set of routes. The map component itself has no automated tests, and jsdom has no
GPU, so check drawing by eye in both modes.
