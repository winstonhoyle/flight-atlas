# Design system

Flight Atlas is one map with a few floating controls. It follows the
[U.S. Web Design System](https://designsystem.digital.gov/) (USWDS) at a high level: its type
pair, system colors, spacing grid, and button styles. It doesn't use the USWDS package itself,
which would outweigh the rest of the app.

The look is plain and public-service. The routes are the content, and the controls stay out
of their way.

## The one rule

**No colors, font sizes, or spacing values outside `app/src/styles/tokens.css`.** Components
read tokens through `var(--fa-…)` in their CSS modules. Map code, which paints on an OpenLayers canvas
where `var()` doesn't work, reads them with `tokenValue()` from `app/src/styles/tokens.ts`.
Check before review:

```sh
grep -rnE '#[0-9a-fA-F]{3,8}\b|rgba?\(' app/src app/scripts --include=*.ts --include=*.tsx --include=*.js --include=*.css | grep -v -e styles/tokens.css -e '\.test\.'
```

The command should print nothing. Tests are left out, since they stand in for tokens the stylesheet defines.

## Files

Each component is three flat files in its feature folder: `Name.tsx`, `Name.module.css`, and
`Name.test.tsx` when it has tests. There are no per-component subfolders or shared stylesheets.

| Folder                       | What lives there                                                                                                                                                                                  |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/src/components/common/` | Domain-free building blocks: `Button`, `IconButton`, `Combobox`, `SegmentedControl`, `Panel`, `Dialog`, `ExternalLink`                                                                            |
| `app/src/components/atlas/`  | The map page: `MapComponent`, `OverlayPanel`, `MonthControls`, `ChangedAirports`, `RouteInfo`, `Legend`, `ListDialog`, `WelcomeDialog`                                                            |
| `app/src/icons/`             | Inline SVG icons                                                                                                                                                                                  |
| `app/src/i18n/`              | The languages, `translator()`, and the catalogs in `locales/*.json`. See [Languages](#languages)                                                                                                  |
| `app/scripts/`               | What the build writes around the app: `pages.js` (pages and articles), `blog.js` (reads the articles), `mapBlock.js` and `mapSvg.js` (their maps), `sortTables.js` (their tables, in the browser) |
| `content/blog/`              | The articles, in Markdown. See [Articles](#articles)                                                                                                                                              |
| `app/src/styles/`            | `tokens.css` (every value), `tokens.ts` (reads them from JS), `index.css` (base styles)                                                                                                           |

A piece with no knowledge of airports or routes goes in `common/`. When two components start
to share a layout, move it into `common/` instead of copying it.

## Tokens

Tokens come in two layers. The palette holds USWDS system colors under their USWDS names
(`--uswds-blue-60v`). The roles (`--fa-color-primary`, `--fa-map-route`) name the job a color
does, and components read only roles, so changing what a role looks like is one line.

### Color

| Role                       | Value                   | Used for                                      |
| -------------------------- | ----------------------- | --------------------------------------------- |
| `--fa-color-text`          | gray-90 `#1b1b1b`       | Body text                                     |
| `--fa-color-text-muted`    | gray-cool-60 `#565c65`  | Hints, labels, icon buttons                   |
| `--fa-color-surface`       | white                   | Panels, dialogs                               |
| `--fa-color-surface-muted` | gray-5 `#f0f0f0`        | API request box, hover                        |
| `--fa-color-border`        | gray-cool-10 `#dfe1e2`  | Panel edges, land on article maps             |
| `--fa-color-hero`          | blue-warm-80v `#162e51` | The blog's hero and band, every page's footer |
| `--fa-color-on-hero`       | white                   | Text on them                                  |
| `--fa-color-on-hero-muted` | gray-cool-10 `#dfe1e2`  | Summaries and dates on them                   |
| `--fa-color-scrim`         | gray-90 at 50%          | Dialog backdrop, the map while a month loads  |
| `--fa-color-primary`       | blue-60v `#005ea2`      | Buttons, links, selected options              |
| `--fa-color-primary-hover` | blue-warm-70v `#1a4480` | Button hover                                  |
| `--fa-color-primary-tint`  | blue-5 `#eff6fb`        | Focused option, outline button hover          |
| `--fa-color-focus`         | blue-40v `#2491ff`      | The focus ring                                |
| `--fa-color-error`         | red-60v `#b50909`       | Error messages                                |

### Map colors

| Role                              | Value                                                 | Used for                                                                                                                 |
| --------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `--fa-map-route`                  | `#64b5f7`                                             | Every drawn route                                                                                                        |
| `--fa-map-route-highlight`        | `#004c97`                                             | Hovered airport's routes, the selected route, airport markers when comparing months, routes and airports on article maps |
| `--fa-map-marker-stroke`          | gray-90 `#1b1b1b`                                     | Airport marker outline                                                                                                   |
| `--fa-map-border`                 | `#a9aeb1`                                             | Country borders on article maps. Decoration, 1.7:1 on land                                                               |
| `--fa-map-destinations-1` to `-5` | `#ff0000`, `#fc8d59`, `#f2f700`, `#62eb07`, `#047a00` | Airport marker fill, 1 to 10 destinations up to over 100                                                                 |

The map keeps its original colors, which aren't USWDS colors. The destinations ramp runs from
red (fewest) to green (most), a pair color-blind readers can confuse, so marker size grows
with the count as well and the legend gives each color's range.

Seasonal, charter, and seasonal charter routes are drawn dashed in the same color, so the signal
isn't color. The legend names the dash, and the route panel spells out each airline's service
("Seasonal · DL").

Markers and routes draw on canvas by default. "Draw the map with your GPU" under Advanced moves them
to the GPU (WebGL) on browsers that have it. Both read the same tokens and look the same, and the
choice is saved in the browser.

When comparing months, a marker counts changed routes, not destinations, so the ramp doesn't
apply: every marker is `--fa-map-route-highlight`, sized by its count, and the legend is
hidden.

### Typography

The USWDS pair, self-hosted as variable fonts in `app/src/assets/fonts/` (SIL OFL 1.1, license
alongside). Public Sans is used for everything except the API request URL, which is set in
Roboto Mono.

| Token                | Size       | Used for                                 |
| -------------------- | ---------- | ---------------------------------------- |
| `--fa-font-size-3xs` | 13px       | Legend rows, tooltips, hints (the floor) |
| `--fa-font-size-2xs` | 14px       | Controls, panel text                     |
| `--fa-font-size-xs`  | 15px       | Spare step                               |
| `--fa-font-size-sm`  | 16px       | Body, panel title                        |
| `--fa-font-size-lg`  | 22px       | Dialog and route info headings           |
| `--fa-font-size-md`  | 17px       | Article text, hero summary               |
| `--fa-font-size-xl`  | 26px       | Headings on blog pages                   |
| `--fa-font-size-2xl` | 32 to 52px | Blog hero title                          |

`--fa-measure` (`68ch`) is the widest a line of article text gets. `--fa-article-map-width`
(`640px`) is the narrowest an article map gets; `WIDTH` in `mapSvg.js` is the same, so its codes stay at 13px.

Sizes are the USWDS theme scale. Weights are `regular` 400, `semibold` 600, and `bold` 700.
Counts use `font-variant-numeric: tabular-nums` so columns line up.

### Spacing

Every margin, padding, gap, inset and focus-ring offset is one of these steps, `0` or `auto`. Nothing
in between, no negative margins except a step's own (`calc(-1 * var(--fa-space-2))`), and no new step
without a row here. `app/scripts/spacing.test.js` fails on any other value, and when this table and
`tokens.css` differ.

| Step             | Value                    | Pixels   | Use it for                                                                                    |
| ---------------- | ------------------------ | -------- | --------------------------------------------------------------------------------------------- |
| `--fa-space-2px` | `0.125rem`               | 2        | Focus-ring offset, legend rows, an icon against its word                                      |
| `--fa-space-05`  | `0.25rem`                | 4        | Between lines that belong together: list rows, a title and its list                           |
| `--fa-space-1`   | `0.5rem`                 | 8        | Between an icon and its label, and between related controls; inside controls, above and below |
| `--fa-space-105` | `0.75rem`                | 12       | Floating controls from the screen edge; between a panel's sections                            |
| `--fa-space-2`   | `1rem`                   | 16       | Page gutter; inside panels and controls, left and right; between cards                        |
| `--fa-space-3`   | `1.5rem`                 | 24       | Inside dialogs and cards; list indent; around tables and maps in text                         |
| `--fa-space-5`   | `2.5rem`                 | 40       | Above a section heading                                                                       |
| `--fa-space-9`   | `clamp(3rem, 7vw, 5rem)` | 48 to 80 | Above and below a full-width band                                                             |

The same thing gets the same spacing everywhere:

| Part                                                                    | Spacing                                                                                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Page gutter, at every width                                             | `-2` left and right                                                                                                             |
| Floating panel, legend and buttons from the screen edge, at every width | `-105` (the bottom row uses `--fa-map-bottom`)                                                                                  |
| Panel                                                                   | `-105` above and below, `-2` left and right, `-105` between sections. The legend is compact: `-1` and `-105`                    |
| Dialog, blog card                                                       | `-3` on all sides. The bar with a long dialog's Close button: `-105` above and below                                            |
| Button, language row, loading label                                     | `-1` above and below, `-2` left and right. Blog buttons have `-3` left and right                                                |
| Menu row                                                                | `-1` above and below, `-105` left and right                                                                                     |
| Table cell                                                              | `-1` above and below, `-2` left and right                                                                                       |
| Icon and label, related controls in a row or column                     | `-1`                                                                                                                            |
| Grid of cards                                                           | `-2`                                                                                                                            |
| List in text                                                            | `-3` indent. A list in columns has it on each item, so every column's bullets clear the column before, and `-2` between columns |
| Table or map in an article                                              | `-3` above and below; caption `-1` from a map                                                                                   |
| Section heading in an article or on `/blog`                             | `-5` above                                                                                                                      |

Space between siblings is a `gap` where the parent is a flex or grid box. Elements in text use margins,
and components reset the browser's own to `0`. Phones use the same steps; only `-9` changes with width.

Not spacing, so not in the scale: component widths and heights, hairline borders (1 to 3px), and text
offsets that follow the font (`text-underline-offset`, `vertical-align`). The API page
(`app/public/docs.html`) matches Swagger UI's own 20px gutter. Map fitting in `MapComponent.tsx` and
the geometry inside `mapSvg.js` are pixels on a drawing, so tokens don't reach them.

### Shape and layers

- Radius is `--fa-radius-sm` 2px, `-md` 4px (controls), `-lg` 8px (panels, dialogs), `-pill`.
- Elevation is the USWDS shadow scale: `--fa-shadow-1` tooltips, `-2` panels and floating buttons, `-3` dialogs.
- Controls sit above the map: `--fa-z-panel` 1000, `-floating` 1100, `-route-info` 1500, `-dialog` 2000, `-menu` 3000.
- Touch targets are at least `--fa-target-min` (44px), except the compact icon buttons inside panels.

## Icons

Material icons (Apache-2.0), the set USWDS draws from, as inline SVG in `app/src/icons/`. There's
no icon library dependency. To add one, copy the 24×24 path into `PATHS` in `icons/index.tsx`
and export a component for it. Icons draw in `currentColor` and are hidden from screen readers;
the button or link around them carries the label.

The UI doesn't use emoji or text arrows (`☰`, `✖`, `←`, `⚙️`). Links that open a new tab
(`ExternalLink`) have no icon, only hidden text for screen readers. A dialog has at most one
paragraph; its links are a grid, not a sentence joined by dots.

## Logo

| File                                                | Use                                                             |
| --------------------------------------------------- | --------------------------------------------------------------- |
| `app/public/logo.svg`                               | Mark and wordmark: welcome dialog                               |
| `app/public/logo-mark.svg`                          | Mark only: SVG favicon, small spaces                            |
| `app/public/favicon.ico`                            | The mark at 16, 32, and 48 px for browsers without SVG favicons |
| `app/public/logo.png`, `logo192.png`, `logo512.png` | Raster copies for the web manifest and link previews            |

The SVGs are redrawn from `logo.png`: a green globe behind a silver compass star, with a red,
white, and green swoosh ending at a plane. The brand colors are measured from the PNG and kept
in the palette as `--brand-*`. They belong to the logo only; the UI uses the USWDS roles.

The logo's green "Flight" and red "Atlas" measure ΔE 4.7 under protanopia, so to some
color-blind readers the two words look like one color. Nothing depends on telling them apart,
so the logo keeps its colors. Don't reuse the brand red and green to mean two different things.

## Accessibility

- Text clears WCAG AA 4.5:1 on its background, and the focus ring clears 3:1.
- UI colors that carry meaning (links and errors) stay at least ΔE 15 apart (CAM02-UCS) under simulated protanopia, deuteranopia, and tritanopia. The map colors are exempt; see Map colors.
- Color is never the only signal. Marker size follows the count, and the highlight is thicker than other routes.
- Focus is always visible: `index.css` draws one ring for every element, and components don't remove it.
- Icon-only buttons have a label (`IconButton` requires one). Links that open a new tab say so to screen readers.
- Motion is short and turns off under `prefers-reduced-motion`.

The UI values above were measured on 2026-10-13: color blindness simulated with `colorspacious`
(Machado 2009) and the `colorblind` package (LMS daltonization), counting the worse of the two.
Measure a new color the same way before adding it.

## Languages

The site is in English, Latin American Spanish, Canadian French, and Brazilian Portuguese.
English is the default and has no URL prefix; the others are under `/es/`, `/fr/`, and `/pt/`.
Each language has its own pages so search engines can index them, and `hreflang` links the
versions of a page together.

- The language switcher is a floating globe button beside the info button, not part of the panel:
  the panel chooses what the map shows, and language applies to the whole site. It opens a dialog
  with one link per language, each written in its own name, and choosing one loads that page.
- The welcome dialog lists the other languages the same way (`LanguageLink`).
- No flags. A flag stands for a country, and the UI uses no emoji.
- Airports, airlines, and cities stay as Wikipedia gives them. So do the problem messages the
  scraper writes.
- Every sentence is one message with `{placeholders}`, so a language can reorder it. Counts use
  plural forms (`tn`), because French and Portuguese treat 0 as singular.
- Translations are written for meaning, not word for word, and follow each language's own rules
  for capitals and punctuation. Canadian French uses "nolisé" for charter and puts a
  non-breaking space before a colon but not before a semicolon.
- Spanish addresses the reader as "tú", French as "vous", and Portuguese as "você".

How the catalogs work and how to add a language is in [app/README.md](app/README.md#languages).

## Pages

Every static page has the same navy footer (`siteFooter`), and every one but the map's has the same white
bar with the logo and main links (`siteHeader`), in the page's language. The map fills the screen, so the
home, airport and airline pages don't scroll and have no bar. Their text, without the footer and articles, is in a
`Dialog` with `wide`, opened by "List view" in the panel. Its Close button stays at the bottom of the screen. `/errors` is a page of the app
and has neither. Their styles are the `.site` rules in `index.css`.

- The bar, the text and the footer share one edge, `--fa-page-width` wide. A paragraph is at most `--fa-measure`.
- The bar stacks on a phone. The footer has the language links; a blog page lists only the languages it is in.
- The Blog link shows in a language once it has an article; the welcome dialog falls back to the English blog.

## Articles

The blog is the one part of the site made to be read, so it has more presence than the map: the
site's bar, a full-width navy hero, white content, a band that leads to the map, and the site's footer. Its
styles are the `.blog` rules in `index.css`. No hero photo, author avatar,
share buttons, pull quotes or motion.

- The hero has the title, the summary and, on an article, the byline and dates. `2xl`, then `md` and
  `2xs` in `--fa-color-on-hero-muted`.
- On `/blog` the hero is "Flight Atlas Blog" beside `ROUTE_ART`, a drawing of routes from one airport.
  It has no summary.
- `/blog` is a heading per month over cards. A card has the date, title, summary and "Read article",
  and the whole card is the title's link. Three to a row, one on a phone.
- An article is one centered column of `md` text, at most `--fa-measure` wide, with `xl` H2s, then
  sources, the airlines and airports it names, and up to three other articles as cards.
- An article's title is in title case everywhere it shows (`titleCase`), so write it either way. Headings, captions
  and column names are in sentence case.
- A table has a border, a caption, column headers on `--fa-color-surface-muted`, row lines and no
  stripes. Numbers are right-aligned (`---:`) and tabular. A wide one scrolls in its own focusable box.
  Its headers are buttons that sort it (`sortTables.js`): the first press shows the largest number, or A first, and an
  arrow shows the direction. Without JavaScript it is a plain table.
  Names beside numbers stay in view while it scrolls. The row under the pointer is `--fa-color-primary-tint`.
- A map (the `.map` rules) has land in `--fa-color-border`, decoration at 1.3:1 and on a white sea. Country borders
  are 1px `--fa-map-border`, solid and behind the routes; there are no state borders or country names. Routes and dots are `--fa-map-route-highlight`, and codes are `3xs` in
  `--fa-color-text` with a white outline. The SVG has classes and no colors of its own.
- Dashed means seasonal or charter, never lost. One map shows one kind of change, so added and lost
  routes are separate maps.
- The routes under a map are in a closed `<details>`, whose summary is `--fa-target-min` tall.
- Codes that would overlap are left off, the busiest airports keeping theirs; the list under the map
  has every route. The caption is below it, `2xs` and muted.
- Nothing but a table's or map's own box scrolls sideways, down to a 320px screen. Long words and URLs break.
- Lists are one column. Service is text: "Seasonal".
- Links in the text are underlined and open in the same tab. Links in the bar and the footer, and the
  buttons, are at least `--fa-target-min` tall.

## Writing

UI text, comments, and docs follow the same rules, taken from Wikipedia's
[Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing).

- Sentence case everywhere, including buttons: "Hide panel", "Search for an airport".
- Say what happened and what to do next. Leave out HTTP codes.
- Plain verbs: "is", "has", "returns". Avoid "leverages", "ensures", "serves as".
- A comment explains why, not what. If the code already says it, delete the comment.
- No closing line that restates the paragraph, no lists of three added for rhythm.

## Checks

| Command          | What it checks                                                                |
| ---------------- | ----------------------------------------------------------------------------- |
| `make app-check` | ESLint, Prettier, TypeScript, the spacing scale, and unit and component tests |
| `make py-check`  | ruff and pytest for the Lambda and the scraper                                |
