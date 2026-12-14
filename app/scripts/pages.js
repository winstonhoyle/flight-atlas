import {
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_NAMES,
  LOCALE_TAGS,
  OG_LOCALES,
  SITE_URL,
  alternates,
  routeIn,
  translator,
  withLocale,
} from "../src/i18n/translate.js";
import {
  airlineHeading,
  airlineTitle,
  airportHeading,
  airportName,
  airportTitle,
  branded,
  fliesFromAbroad,
  homeHeading,
  inAmericas,
  monthLabel,
  routeHeading,
  routeTitle,
} from "../src/i18n/pageText.js";
import { distanceMiles } from "../src/utils/geo.js";
import { groupBy } from "../src/utils/groupBy.js";
import { errorsUrl, monthKey, parseMonthKey } from "../src/utils/monthLinks.js";
import { uniqueRoutes } from "../src/utils/routeDiff.js";
import { serviceLabels } from "../src/utils/routeRows.js";
import { airlinesOnPair } from "./rankChanges.js";

const SITE_NAME = "Flight Atlas";

/** The data month, `{ year, month }`, in the page's language: "November 2026". */
export const monthText = ({ tag }, { year, month }) => monthLabel(tag, year, month);

/** The data month's first day, for `lastmod` and `dateModified`. */
export const monthStart = (month) => `${monthKey(month)}-01`;

/** "Southwest, Delta and American" in the page's language. */
const andList = ({ tag }, items) =>
  new Intl.ListFormat(tag, { style: "long", type: "conjunction" }).format(items);

/** `sentences` as one text, ending with the data month's sentence when the month is known. */
const dated = (i18n, month, ...sentences) =>
  [
    ...sentences,
    ...(month ? [i18n.t("Route map updated {month}.", { month: monthText(i18n, month) })] : []),
  ].join(" ");

/** Search engines cut descriptions at about 160 characters and flag ones much shorter than this. */
export const MIN_DESCRIPTION = 110;

/** The indexed pages whose description is shorter than `MIN_DESCRIPTION`. */
export const shortDescriptions = (pages) =>
  pages.filter((p) => !p.noindex && p.description.length < MIN_DESCRIPTION);

/** The translator pages use when none is given. */
export const ENGLISH = translator({}, DEFAULT_LOCALE);

export const escapeHtml = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Features with a valid IATA code, the first of each. Two airports can share a code, and a page is named by it. */
export const firstPerIata = (features) => {
  const seen = new Set();
  return features.filter((f) => {
    const iata = f.properties?.IATA ?? "";
    if (!/^[A-Z]{3}$/.test(iata) || seen.has(iata)) return false;
    seen.add(iata);
    return true;
  });
};

const PUBLISHER = {
  "@type": "Organization",
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/logo512.png`,
  alternateName: "flightatlas.io",
  description:
    "A map of every direct flight route between airports in the Americas, built monthly from Wikipedia.",
  sameAs: ["https://github.com/winstonhoyle/flight-atlas"],
};
const AUTHOR = {
  "@type": "Person",
  name: "Winston Hoyle",
  url: "https://github.com/winstonhoyle",
  sameAs: ["https://github.com/winstonhoyle"],
};

/** Structured data for a page: its own nodes plus the WebPage around them, dated by the data month. */
const graph = (i18n, url, title, month, crumbs, ...nodes) => ({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      url,
      name: title,
      inLanguage: i18n.tag,
      publisher: PUBLISHER,
      ...(month && { dateModified: monthStart(month) }),
      breadcrumb: {
        "@type": "BreadcrumbList",
        itemListElement: [[i18n.t("Flight route map"), "/"], ...crumbs].map(([name, path], i) => ({
          "@type": "ListItem",
          position: i + 1,
          name,
          item: `${SITE_URL}${i18n.href(path)}`,
        })),
      },
    },
    ...nodes,
  ],
});

/** `items` are `{ code, text }` airports, linked when `names` has a page for them. */
const airportList = (i18n, name, items, names) => ({
  "@type": "ItemList",
  name,
  numberOfItems: items.length,
  itemListElement: items.map(({ code, text }, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: text,
    ...(names[code] && { url: `${SITE_URL}${i18n.href(`/${code}`)}` }),
  })),
});

// Inside a <script> tag, "</" would end the tag early.
const jsonLd = (data) => JSON.stringify(data).replaceAll("</", "<\\/");

const destinations = ({ tn }, n) => tn("{n} destination", "{n} destinations", n);

/** Airports with fewer destinations stay out of the sitemap and search results. */
export const MIN_INDEXED_DESTINATIONS = 3;

/** The languages whose airport and airline pages are in the sitemap and search results. */
const INDEXED_LOCALES = ["en", "es", "pt"];

const indexing = ({ locale }, noindex = false) => ({
  noindex: noindex || !INDEXED_LOCALES.includes(locale),
  locales: INDEXED_LOCALES,
});

export const link = (href, text) => `<a href="${href}">${escapeHtml(text)}</a>`;
export const list = (items, tag = "ul") =>
  `<${tag}>${items.map((item) => `<li>${item}</li>`).join("")}</${tag}>`;
/** "Boston Logan (BOS)", or the code alone for an airport with no name. */
export const airportText = (iata, names) => (names[iata] ? `${names[iata]} (${iata})` : iata);
const airportLink = (iata, names, i18n) =>
  names[iata] ? link(i18n.href(`/${iata}`), airportText(iata, names)) : escapeHtml(iata);
/** An airline's page, or its map in the months of `query`. */
export const airlineLink = (code, airlines, i18n, query = "") =>
  airlines[code]
    ? link(escapeHtml(`${i18n.href(`/airline/${code}`)}${query}`), airlines[code])
    : escapeHtml(code);
const articleRoute = ({ slug }) => `/blog/${slug}`;
/** An article's language; front matter without `lang` is English. */
const articleLang = (article) => article.lang ?? DEFAULT_LOCALE;
/** An article's path in its own language: `/blog/a` or `/pt/blog/b`. */
export const articlePath = (article) => withLocale(articleRoute(article), articleLang(article));
const articleLink = (article) => link(articlePath(article), article.title);
const byText = (a, b) => a.text.localeCompare(b.text);
const byCount = (a, b) => b.count - a.count || byText(a, b);

/** "Southwest Airlines (8), Delta Air Lines (5) and American Airlines (4)": the first three. */
const counted = (i18n, items) =>
  andList(
    i18n,
    items.slice(0, 3).map(({ text, count }) => `${text} (${count})`),
  );

/** Question headings, each with its answer and the list behind it: `[{ question, answer, body }]`. */
const questions = (qas) =>
  qas
    .map(
      ({ question, answer, body }) =>
        `<h3>${escapeHtml(question)}</h3><p>${escapeHtml(answer)}</p>${body}`,
    )
    .join("");

/** The same questions and answers as structured data. */
const faq = (qas) => ({
  "@type": "FAQPage",
  mainEntity: qas.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
});

/** Where the data comes from, linked to the Wikipedia page it was read from when there is one. */
const source = ({ t }, url) =>
  `<p>${escapeHtml(t("Source: {wikipedia} destination tables.")).replace(
    "{wikipedia}",
    url ? link(url, "Wikipedia") : "Wikipedia",
  )}</p>`;

/** The same page in each language, so a visitor and a crawler can switch. */
const languageLinks = (route, { locale }, locales = LOCALES, routes = {}) =>
  locales.length < 2
    ? ""
    : `<p>${locales
        .map((l) =>
          l === locale
            ? `<span lang="${LOCALE_TAGS[l]}">${LOCALE_NAMES[l]}</span>`
            : `<a href="${routeIn(route, l, routes)}" hreflang="${LOCALE_TAGS[l]}" lang="${LOCALE_TAGS[l]}">${LOCALE_NAMES[l]}</a>`,
        )
        .join(" · ")}</p>`;

/** The links every page ends with. */
const footerLinks = (i18n) => [
  link(i18n.href("/airports"), i18n.t("All airports")),
  link(i18n.href("/airlines"), i18n.t("All airlines")),
  link(i18n.href("/rankings"), i18n.t("Airport rankings")),
  link(i18n.href("/"), i18n.t("Flight route map")),
  link(i18n.href("/about"), i18n.t("About Flight Atlas")),
  ...(i18n.blog ? [link(i18n.href("/blog"), i18n.t("Blog"))] : []),
];

/** The bar at the top of every page but the map's, which the map fills. */
const siteHeader = (i18n) =>
  `<header><div class="wrap"><a class="home" href="${i18n.href("/")}"><img src="/logo-mark.svg" alt="" width="40" height="40">${SITE_NAME}</a>` +
  `<nav aria-label="${escapeHtml(i18n.t("Main"))}">${link(i18n.href("/"), i18n.t("Map"))}${link(i18n.href("/airports"), i18n.t("Airports"))}${link(i18n.href("/airlines"), i18n.t("Airlines"))}${i18n.blog ? link(i18n.href("/blog"), i18n.t("Blog")) : ""}</nav></div></header>`;

/** The footer of every page, with `end` after the links. */
const siteFooter = (i18n, end) =>
  `<footer><div class="wrap"><p class="home">${SITE_NAME}</p>${list(footerLinks(i18n))}${end}</div></footer>`;

/** A page's text. With an H1 it is the whole page, under the site's bar; with an H2 it follows the map. */
const section = (heading, summary, body, route, i18n, tag = "h2") => {
  const text = `<section id="about" class="about"><${tag}>${escapeHtml(heading)}</${tag}>${summary ? `<p>${escapeHtml(summary)}</p>` : ""}${body}</section>`;
  const footer = siteFooter(i18n, languageLinks(route, i18n));
  return tag === "h1"
    ? `<div class="site">${siteHeader(i18n)}<main>${text}</main>${footer}</div>`
    : `<div class="site" id="list">${text}${footer}</div>`;
};

/** A page's fields in a language; `route` is its path without the language prefix. */
const page = (i18n, route, fields) => ({
  blog: i18n.blog,
  blogHref: i18n.blogHref,
  route,
  locale: i18n.locale,
  tag: i18n.tag,
  noscript: i18n.t("The interactive map needs JavaScript. The rest of this page works without it."),
  url: `${SITE_URL}${i18n.href(route)}`,
  imageAlt: i18n.t("Flight Atlas: a map of direct flight routes across the Americas."),
  ...fields,
});

/** Unique values of `value(row)` for each `key(row)`. */
const groupSets = (rows, key, value) => {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(key(row))) groups.set(key(row), new Set());
    groups.get(key(row)).add(value(row));
  }
  return groups;
};

/** The quotable first sentence: what flies from the airport, dated by the data month. */
const airportAnswer = (i18n, p, coordinates, airlineCount, month) => {
  const { t, tn } = i18n;
  const vars = {
    airport: `${airportName(i18n, p)} (${p.IATA})`,
    destinations: destinations(i18n, p.destinations),
    airlines: tn("{n} airline", "{n} airlines", airlineCount),
  };
  if (!month) return t("{airport} has direct flights to {destinations} on {airlines}.", vars);
  vars.month = monthText(i18n, month);
  return inAmericas(coordinates)
    ? t("{airport} has nonstop flights to {destinations} on {airlines} as of {month}.", vars)
    : t(
        "{airport} has nonstop flights to {destinations} in the Americas on {airlines} as of {month}.",
        vars,
      );
};

const airlineAnswer = (i18n, airline, airports, abroad, month) => {
  const { tn } = i18n;
  if (!month) {
    return tn(
      "{airline} flies direct from {n} airport on this map.",
      "{airline} flies direct from {n} airports on this map.",
      airports,
      { airline },
    );
  }
  const vars = { airline, month: monthText(i18n, month) };
  return abroad
    ? tn(
        "{airline} flies nonstop to and from the Americas at {n} airport as of {month}.",
        "{airline} flies nonstop to and from the Americas at {n} airports as of {month}.",
        airports,
        vars,
      )
    : tn(
        "{airline} flies nonstop from {n} airport as of {month}.",
        "{airline} flies nonstop from {n} airports as of {month}.",
        airports,
        vars,
      );
};

/** The articles in the page's language that name its airport or airline. */
const newsPart = (i18n, articles) =>
  articles.length
    ? `<div class="articles"><h3>${escapeHtml(i18n.t("In the news"))}</h3>${list(articles.map(articleLink))}</div>`
    : "";

/** The airports at one end (1 for the origin, 2 for the destination) of these rows, with the airlines on each. */
const airportsAt = (rows, end, names) =>
  [
    ...groupSets(
      rows,
      (r) => r[end],
      (r) => r[0],
    ),
  ].map(([code, codes]) => ({ code, codes, count: codes.size, text: names[code] ?? code }));

/** Each airport, alphabetically, with the airlines that fly it. */
const airportAirlines = (items, names, airlines, i18n) =>
  list(
    items.toSorted(byText).map(
      ({ code, codes }) =>
        `${airportLink(code, names, i18n)}: ${escapeHtml(
          [...codes]
            .map((c) => airlines[c] ?? c)
            .sort()
            .join(", "),
        )}`,
    ),
  );

/** `/changes/2026-11`: the route changes into that month. */
const changesRoute = (month) => `/changes/${monthKey(month)}`;

/** "Atlanta (ATL) – Boston (BOS), Seasonal". */
const routeText = ([, src, dst, service], names, i18n) =>
  `${airportLink(src, names, i18n)} – ${airportLink(dst, names, i18n)}${
    service ? `, ${escapeHtml(serviceLabels(i18n.t)[service])}` : ""
  }`;

/** "Delta Air Lines: Atlanta (ATL) – Boston (BOS)" for each route, by airline. */
const changeItems = (rows, names, airlines, i18n, note = () => "") =>
  list(
    rows
      .map((row) => ({ row, text: airlines[row[0]] ?? row[0] }))
      .sort((a, b) => byText(a, b) || a.row[1].localeCompare(b.row[1]))
      .map(({ row, text }) => `${escapeHtml(text)}: ${routeText(row, names, i18n)}${note(row)}`),
  );

/** Routes counted as neither new nor lost, with why: `items` are `{ row, … }` and `note` ends each one's line. */
const uncountedPart = (heading, explanation, items, note, names, airlines, i18n) => {
  const byRow = new Map(items.map((item) => [item.row, item]));
  return items.length
    ? `<h2>${escapeHtml(heading)}</h2><p>${escapeHtml(explanation)}</p>` +
        changeItems([...byRow.keys()], names, airlines, i18n, (row) => `: ${note(byRow.get(row))}`)
    : "";
};

const waitingPart = (waiting, names, airlines, i18n) =>
  uncountedPart(
    i18n.t("Listed by one airport"),
    i18n.t(
      "The Wikipedia pages of these routes’ two airports disagree, so they are counted as neither new nor lost.",
    ),
    waiting,
    ({ listedBy, since }) =>
      escapeHtml(
        i18n.t("listed by {airport} only, since {month}", {
          airport: listedBy,
          month: monthText(i18n, since),
        }),
      ),
    names,
    airlines,
    i18n,
  );

const unreadablePart = (heading, explanation, unreadable, month, names, airlines, i18n) =>
  uncountedPart(
    heading,
    explanation,
    unreadable,
    ({ airport }) =>
      link(
        escapeHtml(i18n.href(errorsUrl(airport, month))),
        i18n.t("problem at {airport}", { airport }),
      ),
    names,
    airlines,
    i18n,
  );

/** "3 new routes and 1 dropped route since October 2026." */
const changeSummary = (i18n, added, lost, from) =>
  i18n.t("{added} and {lost} since {from}.", {
    added: i18n.tn("{n} new route", "{n} new routes", added.length),
    lost: i18n.tn("{n} dropped route", "{n} dropped routes", lost.length),
    from: monthText(i18n, from),
  });

/**
 * The "what changed" question for one airport's or airline's rows of `changes`
 * (`{ from, to, added, lost }`), or nothing when they didn't change.
 */
const changeQuestion = (i18n, question, changes, keep, names, airlines) => {
  if (!changes) return [];
  const added = uniqueRoutes(changes.added.filter(keep));
  const lost = uniqueRoutes(changes.lost.filter(keep));
  if (!added.length && !lost.length) return [];
  const { t } = i18n;
  const part = (label, rows) =>
    rows.length
      ? `<h4>${escapeHtml(t(label))}</h4>${changeItems(rows, names, airlines, i18n)}`
      : "";
  return [
    {
      question,
      answer: changeSummary(i18n, added, lost, changes.from),
      body:
        part("New routes", added) +
        part("Lost routes", lost) +
        `<p>${link(i18n.href(changesRoute(changes.to)), t("Every route change in {month}", { month: monthText(i18n, changes.to) }))} · ${link(i18n.href("/changes"), t("Route changes by month"))}</p>`,
    },
  ];
};

/** Every route added and dropped between two months, `changes` being `{ from, to, added, lost }`. */
export const changesPage = (changes, names = {}, airlines = {}, i18n = ENGLISH) => {
  const { t } = i18n;
  const route = changesRoute(changes.to);
  const month = monthText(i18n, changes.to);
  const heading = t("New and dropped nonstop routes, {month}", { month });
  const title = `${heading} | ${SITE_NAME}`;
  const added = uniqueRoutes(changes.added);
  const lost = uniqueRoutes(changes.lost);
  const unreadable = (change) => (changes.unreadable ?? []).filter((u) => u.change === change);
  const summary = changeSummary(i18n, added, lost, changes.from);
  const part = (label, rows) =>
    rows.length
      ? `<h2>${escapeHtml(t(label))}</h2>${changeItems(rows, names, airlines, i18n)}`
      : "";
  return page(i18n, route, {
    path: route.slice(1),
    noApp: true,
    title,
    description: `${summary} ${t("Nonstop routes airlines started and stopped in the Americas, from Wikipedia.")}`,
    heading,
    summary,
    section: section(
      heading,
      summary,
      part("New routes", added) +
        part("Lost routes", lost) +
        unreadablePart(
          t("Listed now, unreadable before"),
          t(
            "A problem on a Wikipedia page may have hidden these routes the month before, so they aren’t counted as new.",
          ),
          unreadable("added"),
          changes.from,
          names,
          airlines,
          i18n,
        ) +
        unreadablePart(
          t("Listed before, unreadable now"),
          t(
            "These routes were listed before, but a problem on a Wikipedia page may hide them this month, so they aren’t counted as lost.",
          ),
          unreadable("lost"),
          changes.to,
          names,
          airlines,
          i18n,
        ) +
        waitingPart(changes.waiting ?? [], names, airlines, i18n) +
        source(i18n),
      route,
      i18n,
      "h1",
    ),
    data: graph(i18n, `${SITE_URL}${i18n.href(route)}`, title, changes.to, [[heading, route]]),
  });
};

/** Route pages in the first batch; 0 writes none. Raise it as its own release (see PROMPT.md, 3.1). */
export const ROUTE_PAGES = 0;

/** The `n` [src, dst] pairs flown by the most airlines, both ends having a page. */
export const busiestRoutes = (legs, names, n = ROUTE_PAGES) =>
  [
    ...groupSets(
      legs,
      (r) => `${r[1]}/${r[2]}`,
      (r) => r[0],
    ),
  ]
    .filter(([pair]) => pair.split("/").every((code) => names[code]))
    .map(([pair, codes]) => ({ pair, count: codes.size, text: pair }))
    .sort(byCount)
    .slice(0, n)
    .map(({ pair }) => pair.split("/"));

/** "1,234 miles" in English, "1.986 kilómetros" elsewhere. */
const distanceText = ({ locale, tag }, miles) =>
  new Intl.NumberFormat(tag, {
    style: "unit",
    unit: locale === DEFAULT_LOCALE ? "mile" : "kilometer",
    maximumFractionDigits: 0,
    unitDisplay: "long",
  }).format(locale === DEFAULT_LOCALE ? miles : miles * 1.609344);

/**
 * `/TUS/DAL`: the airlines flying one route nonstop. `from` and `to` are airport features, `rows`
 * the route's [airline, src, dst] rows. English only; the map loads with the route chosen.
 */
export const routePage = (from, to, rows, names, airlines, i18n = ENGLISH, { month } = {}) => {
  const { t, tn } = i18n;
  const [a, b] = [from.properties, to.properties];
  const route = `/${a.IATA}/${b.IATA}`;
  const url = `${SITE_URL}${i18n.href(route)}`;
  const title = routeTitle(i18n, a, b);
  const heading = routeHeading(i18n, a, b);
  const carriers = [...new Set(rows.map((r) => r[0]))].map((c) => airlines[c] ?? c).sort();
  const vars = { from: `${a.City || a.Name} (${a.IATA})`, to: `${b.City || b.Name} (${b.IATA})` };
  const answer = dated(
    i18n,
    month,
    tn(
      "{n} airline flies nonstop from {from} to {to}: {airlines}.",
      "{n} airlines fly nonstop from {from} to {to}: {airlines}.",
      carriers.length,
      { ...vars, airlines: andList(i18n, carriers) },
    ),
    t("The flight covers {distance}.", {
      distance: distanceText(
        i18n,
        distanceMiles(from.geometry.coordinates, to.geometry.coordinates),
      ),
    }),
  );
  const qas = [
    { question: t("Which airlines fly nonstop from {from} to {to}?", vars), answer, body: "" },
  ];
  return page(i18n, route, {
    path: `${a.IATA}/${b.IATA}`,
    locales: [DEFAULT_LOCALE],
    title,
    description: answer,
    heading,
    summary: answer,
    section: section(
      heading,
      "",
      questions(qas) +
        `<p>${airportLink(a.IATA, names, i18n)} · ${airportLink(b.IATA, names, i18n)} · ${link(
          i18n.href(`/${b.IATA}/${a.IATA}`),
          t("{from} to {to}", { from: b.IATA, to: a.IATA }),
        )}</p>${source(i18n)}`,
      route,
      i18n,
    ),
    data: graph(
      i18n,
      url,
      title,
      month,
      [
        [a.Name, `/${a.IATA}`],
        [heading, route],
      ],
      faq(qas),
    ),
  });
};

/** `/changes`: every month's route changes, newest first. `history` is a list of `changes`. */
export const changesIndexPage = (history, i18n = ENGLISH) => {
  const { t } = i18n;
  const [latest] = history;
  return directoryPage(
    i18n,
    "/changes",
    t("Route changes by month"),
    [
      t("The nonstop routes airlines added and dropped in the Americas, month by month."),
      changeSummary(i18n, uniqueRoutes(latest.added), uniqueRoutes(latest.lost), latest.from),
    ].join(" "),
    t("The nonstop routes airlines added and dropped in the Americas, month by month."),
    list(
      history.map(
        (changes) =>
          `${link(i18n.href(changesRoute(changes.to)), monthText(i18n, changes.to))}: ${escapeHtml(
            changeSummary(
              i18n,
              uniqueRoutes(changes.added),
              uniqueRoutes(changes.lost),
              changes.from,
            ),
          )}`,
      ),
    ),
  );
};

/**
 * `routes` are this airport's [airline, src, dst] rows; `names` maps IATA to name for airports with a
 * page. `inbound` are the rows to it, `nearby` the closest airports' codes, `month` the data's `{ year, month }`,
 * `changes` the month's `{ from, to, added, lost }` rows or null.
 */
export const airportPage = (
  { properties: p, geometry },
  routes = [],
  names = {},
  airlines = {},
  i18n = ENGLISH,
  { month, inbound = [], nearby = [], changes = null, news = [] } = {},
) => {
  const { t, tn } = i18n;
  const route = `/${p.IATA}`;
  const url = `${SITE_URL}${i18n.href(route)}`;
  const byAirline = [
    ...groupSets(
      routes,
      (r) => r[0],
      (r) => r[2],
    ),
  ]
    .map(([code, dsts]) => ({ code, count: dsts.size, text: airlines[code] ?? code }))
    .sort(byCount);
  const airlineDestinations = byAirline.map(
    ({ code, count }) => `${airlineLink(code, airlines, i18n)}: ${destinations(i18n, count)}`,
  );
  const byDestination = airportsAt(routes, 2, names);
  const byOrigin = airportsAt(inbound, 1, names);
  const heading = airportHeading(i18n, p, geometry.coordinates);
  const top = byAirline.slice(0, 3).map((a) => a.text);
  const vars = {
    place: p.City || p.Name,
    airport: p.IATA,
    airlines:
      byAirline.length > top.length
        ? tn(
            "{n} airline, including {names}",
            "{n} airlines, including {names}",
            byAirline.length,
            {
              names: andList(i18n, top),
            },
          )
        : andList(i18n, top),
  };
  const flights = !top.length
    ? tn(
        "Nonstop flights from {place} ({airport}) to {n} destination.",
        "Nonstop flights from {place} ({airport}) to {n} destinations.",
        p.destinations,
        vars,
      )
    : inAmericas(geometry.coordinates)
      ? tn(
          "Nonstop flights from {place} ({airport}) to {n} destination on {airlines}.",
          "Nonstop flights from {place} ({airport}) to {n} destinations on {airlines}.",
          p.destinations,
          vars,
        )
      : tn(
          "Nonstop flights from {place} ({airport}) to {n} destination in the Americas on {airlines}.",
          "Nonstop flights from {place} ({airport}) to {n} destinations in the Americas on {airlines}.",
          p.destinations,
          vars,
        );
  const title = airportTitle(i18n, p, geometry.coordinates);
  const asked = { place: `${p.City || p.Name} (${p.IATA})` };
  const qas = routes.length
    ? [
        {
          question: t("Where can I fly nonstop from {place}?", asked),
          answer: [
            airportAnswer(i18n, p, geometry.coordinates, byAirline.length, month),
            t("Destinations with the most airlines: {list}.", {
              list: counted(i18n, byDestination.toSorted(byCount)),
            }),
          ].join(" "),
          body: airportAirlines(byDestination, names, airlines, i18n),
        },
        {
          question: t("Which airlines fly nonstop from {place}?", asked),
          answer:
            byAirline.length > 1
              ? t("Airlines with the most destinations: {list}.", {
                  list: counted(i18n, byAirline),
                })
              : t("{airline} flies every route.", { airline: byAirline[0].text }),
          body: list(airlineDestinations),
        },
        ...(byOrigin.length
          ? [
              {
                question: t("Which airports have nonstop flights to {place}?", asked),
                answer: tn(
                  "{n} airport lists nonstop flights to {airport}.",
                  "{n} airports list nonstop flights to {airport}.",
                  byOrigin.length,
                  { airport: p.IATA },
                ),
                body: airportAirlines(byOrigin, names, airlines, i18n),
              },
            ]
          : []),
        ...changeQuestion(
          i18n,
          t("What changed at {place} in {month}?", {
            ...asked,
            month: changes && monthText(i18n, changes.to),
          }),
          changes,
          (r) => r[1] === p.IATA,
          names,
          airlines,
        ),
      ]
    : [];
  return page(i18n, route, {
    ...indexing(i18n, p.destinations < MIN_INDEXED_DESTINATIONS),
    path: p.IATA,
    title,
    description: dated(i18n, month, flights),
    heading,
    summary: tn(
      "{airport} has direct flights to {n} destination.",
      "{airport} has direct flights to {n} destinations.",
      p.destinations,
      { airport: p.Name },
    ),
    section:
      routes.length || news.length
        ? section(
            heading,
            "",
            `${questions(qas)}${newsPart(i18n, news)}${
              nearby.length
                ? `<h3>${escapeHtml(t("Nearby airports"))}</h3>${list(nearby.map((code) => airportLink(code, names, i18n)))}`
                : ""
            }${source(i18n, p.url)}`,
            route,
            i18n,
          )
        : "",
    data: graph(
      i18n,
      url,
      title,
      month,
      [
        [t("All airports"), "/airports"],
        [p.Name, route],
      ],
      {
        "@type": "Airport",
        name: p.Name,
        iataCode: p.IATA,
        url,
        ...(p.url && { sameAs: p.url }),
        geo: {
          "@type": "GeoCoordinates",
          latitude: geometry.coordinates[1],
          longitude: geometry.coordinates[0],
        },
      },
      ...(byDestination.length
        ? [airportList(i18n, t("Destinations"), byDestination.toSorted(byText), names)]
        : []),
      ...(qas.length ? [faq(qas)] : []),
    ),
  });
};

/**
 * `routes` are this airline's [airline, src, dst] rows; `names` maps IATA to name for airports with a
 * page; `coords` maps IATA to [lon, lat]. `month` is the data's `{ year, month }`, `changes` the
 * month's `{ from, to, added, lost }` rows or null.
 */
export const airlinePage = (
  code,
  name,
  routes = [],
  names = {},
  i18n = ENGLISH,
  { month, coords = {}, changes = null, news = [] } = {},
) => {
  const { t, tn } = i18n;
  const route = `/airline/${code}`;
  const url = `${SITE_URL}${i18n.href(route)}`;
  const origins = [
    ...groupSets(
      routes,
      (r) => r[1],
      (r) => r[2],
    ),
  ]
    .map(([src, dsts]) => ({ src, count: dsts.size, text: names[src] ?? src }))
    .sort(byCount);
  const originItems = origins.map(
    ({ src, count }) => `${airportLink(src, names, i18n)}: ${destinations(i18n, count)}`,
  );
  const abroad = fliesFromAbroad(routes, coords);
  const heading = airlineHeading(i18n, name, code, abroad);
  const vars = { airline: name };
  const title = airlineTitle(i18n, name, abroad);
  const qas = routes.length
    ? [
        {
          question: t("Where does {airline} fly nonstop?", vars),
          answer: [
            airlineAnswer(i18n, name, origins.length, abroad, month),
            ...(origins.length > 1
              ? [
                  t("Airports with the most {airline} destinations: {list}.", {
                    ...vars,
                    list: counted(i18n, origins),
                  }),
                ]
              : []),
          ].join(" "),
          body: list(originItems),
        },
        ...changeQuestion(
          i18n,
          t("What changed for {airline} in {month}?", {
            ...vars,
            month: changes && monthText(i18n, changes.to),
          }),
          changes,
          (r) => r[0] === code,
          names,
          { [code]: name },
        ),
      ]
    : [];
  return page(i18n, route, {
    ...indexing(i18n),
    path: `airline/${code}`,
    title,
    description: dated(
      i18n,
      month,
      abroad
        ? tn(
            "Every nonstop route {airline} flies to and from the Americas, across {n} airport.",
            "Every nonstop route {airline} flies to and from the Americas, across {n} airports.",
            origins.length,
            vars,
          )
        : tn(
            "Where {airline} flies: every nonstop route from its {n} airport, busiest first.",
            "Where {airline} flies: every nonstop route from its {n} airports, busiest first.",
            origins.length,
            vars,
          ),
    ),
    heading,
    summary: t("The direct routes {airline} flies from airports in the Americas.", {
      airline: name,
    }),
    section:
      routes.length || news.length
        ? section(
            heading,
            "",
            `${questions(qas)}${newsPart(i18n, news)}${source(i18n)}`,
            route,
            i18n,
          )
        : "",
    data: graph(
      i18n,
      url,
      title,
      month,
      [[name, route]],
      { "@type": "Airline", name, iataCode: code, url },
      ...(origins.length
        ? [
            airportList(
              i18n,
              t("Airports"),
              origins.map(({ src, text }) => ({ code: src, text })),
              names,
            ),
          ]
        : []),
      ...(qas.length ? [faq(qas)] : []),
    ),
  });
};

/** A page for what the newest month doesn't have. The app opens it on `last`, the last snapshot that did. */
const departedPage = (
  i18n,
  route,
  { name, title, heading, body, crumbs, noindex, last, month, news },
) => {
  const summary = i18n.t(
    "{name} is no longer listed in the {month} data. It was last listed in {last}.",
    { name, month: monthText(i18n, month), last: monthText(i18n, last) },
  );
  return page(i18n, route, {
    path: route.slice(1),
    ...indexing(i18n, noindex),
    month: monthKey(last),
    title,
    description: `${summary} ${i18n.t("Its last nonstop routes are listed here.")}`,
    heading,
    summary,
    section: section(
      heading,
      summary,
      `<h3>${escapeHtml(i18n.t("Routes in {month}", { month: monthText(i18n, last) }))}</h3>${newsPart(i18n, news)}${body}`,
      route,
      i18n,
    ),
    data: graph(i18n, `${SITE_URL}${i18n.href(route)}`, title, month, crumbs),
  });
};

/** An airport the newest month doesn't have. `rows` are its routes in `last`, the last snapshot that had it. */
export const departedAirportPage = (
  { properties: p, geometry },
  rows,
  last,
  month,
  names = {},
  airlines = {},
  i18n = ENGLISH,
  news = [],
) => {
  const route = `/${p.IATA}`;
  return departedPage(i18n, route, {
    name: `${p.Name} (${p.IATA})`,
    title: airportTitle(i18n, p, geometry.coordinates),
    heading: airportHeading(i18n, p, geometry.coordinates),
    body: airportAirlines(airportsAt(rows, 2, names), names, airlines, i18n) + source(i18n, p.url),
    crumbs: [
      [i18n.t("All airports"), "/airports"],
      [p.Name, route],
    ],
    noindex: p.destinations < MIN_INDEXED_DESTINATIONS,
    last,
    month,
    news,
  });
};

/**
 * An airline the newest month doesn't have. `rows` are its routes in `last`, the last snapshot that
 * had it; `current` are every airline's rows in the newest month.
 */
export const departedAirlinePage = (
  code,
  name,
  rows,
  last,
  current,
  month,
  names = {},
  airlines = {},
  i18n = ENGLISH,
  news = [],
) => {
  const { t } = i18n;
  const route = `/airline/${code}`;
  const coords = Object.fromEntries(
    last.listed.map((f) => [f.properties.IATA, f.geometry.coordinates]),
  );
  const abroad = fliesFromAbroad(rows, coords);
  const stillFlying = airlinesOnPair(current);
  const items = uniqueRoutes(rows).map((row) => {
    const others = stillFlying(row)
      .map((other) => airlines[other] ?? other)
      .sort();
    const now = others.length
      ? t("still listed: {airlines}", { airlines: andList(i18n, others) })
      : t("no other airline listed");
    return `${routeText(row, names, i18n)}: ${escapeHtml(now)}`;
  });
  return departedPage(i18n, route, {
    name,
    title: airlineTitle(i18n, name, abroad),
    heading: airlineHeading(i18n, name, code, abroad),
    body: list(items) + source(i18n),
    crumbs: [[name, route]],
    noindex: false,
    last,
    month,
    news,
  });
};

export const errorsPage = (i18n = ENGLISH) => {
  const { t } = i18n;
  const route = "/errors";
  const title = `${t("Wikipedia data problems")} | ${SITE_NAME}`;
  return page(i18n, route, {
    path: "errors",
    noindex: i18n.locale !== DEFAULT_LOCALE,
    locales: [DEFAULT_LOCALE],
    title,
    description: t(
      "Wikipedia airport and airline pages the Flight Atlas scraper couldn't fully read, by airport and airline, so their routes may be missing from the map.",
    ),
    heading: t("Wikipedia data problems"),
    summary: t(
      "Pages the scraper couldn't fully read, so some routes may be missing from the map.",
    ),
    data: {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: title,
      url: `${SITE_URL}${i18n.href(route)}`,
      inLanguage: i18n.tag,
    },
  });
};

/** Written as 404.html: with it present, the host stops answering unknown paths with index.html. English only. */
export const notFoundPage = (i18n = ENGLISH) => {
  const route = "/404";
  const title = `Page not found | ${SITE_NAME}`;
  return page(i18n, route, {
    path: "404",
    noApp: true,
    noindex: true,
    title,
    description: "This page doesn't exist. Pick an airport on the map to see where it flies.",
    heading: "Page not found",
    summary: "This page doesn't exist.",
    section: section(
      "Page not found",
      "There's no page at this address. Check the airport code, or pick an airport on the map.",
      "",
      route,
      i18n,
      "h1",
    ),
    data: {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: title,
      url: `${SITE_URL}${route}`,
    },
  });
};

/** A plain page of lists; the app would send it home. `body` is its HTML. */
const directoryPage = (i18n, route, heading, description, summary, body, fields = {}) => {
  const title = `${heading} | ${SITE_NAME}`;
  return page(i18n, route, {
    path: route.slice(1),
    noApp: true,
    title,
    description,
    heading,
    summary,
    section: section(heading, summary, body, route, i18n, "h1"),
    data: graph(i18n, `${SITE_URL}${i18n.href(route)}`, title, null, [[heading, route]], {
      "@type": "CollectionPage",
      name: title,
      url: `${SITE_URL}${i18n.href(route)}`,
    }),
    ...fields,
  });
};

const SMALL_WORDS = /^(a|an|and|as|at|but|by|for|from|in|no|nor|of|on|or|per|the|to|vs|with)$/;

/** "Norse's Routes, and Who Still Flies Them". */
export const titleCase = (text) =>
  text
    .split(" ")
    .map((word, i) =>
      i && SMALL_WORDS.test(word) ? word : word.replace(/^\p{Ll}/u, (c) => c.toUpperCase()),
    )
    .join(" ");

const longDate = (i18n, date) =>
  new Intl.DateTimeFormat(i18n.tag, { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));

const time = (i18n, date) => `<time datetime="${date}">${longDate(i18n, date)}</time>`;

/** Articles as `{ slug, lang, title, description, date, draft }`, as cards with their dates and summaries. */
const articleCards = (i18n, articles) =>
  `<ul class="cards">${articles
    .map(
      (a) =>
        `<li><p class="eyebrow">${a.draft ? `${escapeHtml(i18n.t("Draft"))} · ` : ""}${time(i18n, a.date)}</p><h3>${articleLink(a)}</h3><p>${escapeHtml(a.description)}</p><p class="more" aria-hidden="true">${escapeHtml(i18n.t("Read article"))}</p></li>`,
    )
    .join("")}</ul>`;

/** Routes fanning out from one airport: decoration for the `/blog` hero. */
const ROUTE_ART = (() => {
  const [x, y] = [70, 190];
  const ends = [
    [150, 50],
    [235, 95],
    [290, 30],
    [350, 135],
    [420, 65],
    [455, 185],
    [300, 225],
  ];
  const arcs = ends.map(
    ([a, b]) => `<path d="M${x} ${y}Q${(x + a) / 2} ${Math.min(y, b) - 45} ${a} ${b}"/>`,
  );
  const dots = [[x, y, 9], ...ends].map(
    ([a, b, r = 5]) => `<circle cx="${a}" cy="${b}" r="${r}"/>`,
  );
  return `<svg class="art" viewBox="0 0 480 250" aria-hidden="true">${arcs.join("")}${dots.join("")}</svg>`;
})();

/** A blog page: the site's bar, a hero with the heading, `body`, a way to the map, and the footer. */
const blogSection = (i18n, heading, summary, meta, body, languages = "") =>
  `<section id="about" class="site blog">` +
  siteHeader(i18n) +
  `<div class="hero"><div class="wrap"><h1>${escapeHtml(heading)}</h1>${summary ? `<p class="lead">${escapeHtml(summary)}</p>` : ""}${meta}</div></div>` +
  `<main class="wrap">${body}</main>` +
  `<div class="band"><div class="wrap"><h2>${escapeHtml(i18n.t("See where every airport flies"))}</h2><p>${escapeHtml(i18n.t("Pick an airport or airline on the map to see its nonstop routes."))}</p>` +
  `<p class="actions"><a class="button" href="${i18n.href("/")}">${escapeHtml(i18n.t("Open the route map"))}</a><a class="button quiet" href="${i18n.href("/about")}">${escapeHtml(i18n.t("How the data is made"))}</a></p></div></div>` +
  siteFooter(i18n, source(i18n) + languages) +
  `</section>`;

/** Where feed readers and search engines find new articles, in each language's blog. */
const FEED = "/blog/rss.xml";

/** What an article is about, as structured data that points at the pages with the same names. */
const entities = (type, codes, names, base) =>
  codes
    .filter((code) => names[code])
    .map((code) => ({
      "@type": type,
      name: names[code],
      iataCode: code,
      url: `${SITE_URL}${base}${code}`,
    }));

/**
 * `/blog/<slug>` in the article's language. `article` comes from `loadBlog`, `others` are the rest in that
 * language. Its `versions` (`{ en: "/blog/a", pt: "/blog/b" }`) are its translations, for hreflang. A
 * draft is kept out of search.
 */
export const articlePage = (article, names = {}, airlines = {}, i18n = ENGLISH, others = []) => {
  const { t } = i18n;
  const { title: heading, description, date, updated, author, sources } = article;
  const route = articleRoute(article);
  const url = `${SITE_URL}${i18n.href(route)}`;
  const title = branded(heading);
  const versions = article.versions ?? { [i18n.locale]: route };
  const locales = LOCALES.filter((l) => versions[l]);
  const related = [
    ...article.airlines.map((code) => airlineLink(code, airlines, i18n)),
    ...article.airports.map((code) => airportLink(code, names, i18n)),
  ];
  const meta = [
    ...(article.draft ? [escapeHtml(t("Draft"))] : []),
    escapeHtml(t("By {author}", { author })),
    escapeHtml(t("Published {date}")).replace("{date}", time(i18n, date)),
    ...(updated !== date
      ? [escapeHtml(t("Updated {date}")).replace("{date}", time(i18n, updated))]
      : []),
  ];
  return page(i18n, route, {
    path: route.slice(1),
    noApp: true,
    locales,
    routes: versions,
    noindex: article.draft,
    feed: i18n.href(FEED),
    published: date,
    lastmod: updated,
    title,
    description,
    heading,
    summary: description,
    section: blogSection(
      i18n,
      heading,
      description,
      `<p class="meta">${meta.join(" · ")}</p>`,
      `<article>${article.html}` +
        (sources.length
          ? `<h2>${escapeHtml(t("Sources"))}</h2>${list(sources.map((source) => link(escapeHtml(source), source)))}`
          : "") +
        (related.length
          ? `<h2>${escapeHtml(t("Airlines and airports"))}</h2>${list(related)}`
          : "") +
        `</article><script type="module" src="/sort-tables.js"></script>${others.length ? `<h2>${escapeHtml(t("More articles"))}</h2>${articleCards(i18n, others.slice(0, 3))}` : ""}`,
      languageLinks(route, i18n, locales, versions),
    ),
    data: graph(
      i18n,
      url,
      title,
      null,
      [
        [t("Blog"), "/blog"],
        [heading, route],
      ],
      {
        "@type": "BlogPosting",
        headline: heading,
        description,
        datePublished: date,
        dateModified: updated,
        author: author === AUTHOR.name ? AUTHOR : { "@type": "Person", name: author },
        publisher: PUBLISHER,
        image: `${SITE_URL}/og-image.png`,
        url,
        mainEntityOfPage: url,
        inLanguage: i18n.tag,
        isPartOf: {
          "@type": "Blog",
          name: t("Flight Atlas blog"),
          url: `${SITE_URL}${i18n.href("/blog")}`,
        },
        about: [
          ...entities("Airline", article.airlines, airlines, "/airline/"),
          ...entities("Airport", article.airports, names, "/"),
        ],
        ...(sources.length && { citation: sources }),
      },
      ...(article.questions.length ? [faq(article.questions)] : []),
    ),
  });
};

const blogSummary = (i18n) =>
  i18n.t(
    "Articles on the nonstop routes airlines start and drop in the Americas, written from each month’s route data, with maps and tables.",
  );

/** `/blog` in a language: its articles by month, newest first. `locales` are the languages with a blog. */
export const blogPage = (articles, i18n = ENGLISH, locales = [i18n.locale]) =>
  directoryPage(i18n, "/blog", i18n.t("Blog"), blogSummary(i18n), blogSummary(i18n), "", {
    lastmod: articles
      .map((a) => a.updated)
      .sort()
      .at(-1),
    locales,
    feed: i18n.href(FEED),
    section: blogSection(
      i18n,
      i18n.t("Flight Atlas Blog"),
      "",
      ROUTE_ART,
      [...groupBy(articles, (a) => a.date.slice(0, 7))]
        .map(
          ([month, posts]) =>
            `<h2>${monthText(i18n, parseMonthKey(month))}</h2>${articleCards(i18n, posts)}`,
        )
        .join(""),
      languageLinks("/blog", i18n, locales),
    ),
  });

/** `/blog/rss.xml` in a language: each of its articles' summary and link. */
export const rssXml = (articles, i18n = ENGLISH) => {
  const items = articles.map((a) => {
    const url = `${SITE_URL}${articlePath(a)}`;
    return `  <item>
    <title>${escapeHtml(a.title)}</title>
    <link>${url}</link>
    <guid>${url}</guid>
    <pubDate>${new Date(a.date).toUTCString()}</pubDate>
    <description>${escapeHtml(a.description)}</description>
  </item>
`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${escapeHtml(i18n.t("Flight Atlas blog"))}</title>
  <link>${SITE_URL}${i18n.href("/blog")}</link>
  <description>${escapeHtml(blogSummary(i18n))}</description>
  <language>${i18n.tag}</language>
  <atom:link href="${SITE_URL}${i18n.href(FEED)}" rel="self" type="application/rss+xml"/>
${items.join("")}</channel>
</rss>
`;
};

const DAY = 24 * 60 * 60 * 1000;

/** `/news-sitemap.xml`: the articles of the last two days, as Google News asks. */
export const newsXml = (articles, now = Date.now()) => {
  const urls = articles
    .filter(({ date }) => Date.parse(date) <= now && now - Date.parse(date) < 3 * DAY)
    .map(
      (a) => `  <url>
    <loc>${SITE_URL}${articlePath(a)}</loc>
    <news:news>
      <news:publication><news:name>${SITE_NAME}</news:name><news:language>${articleLang(a)}</news:language></news:publication>
      <news:publication_date>${a.date}</news:publication_date>
      <news:title>${escapeHtml(a.title)}</news:title>
    </news:news>
  </url>
`,
    );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls.join("")}</urlset>
`;
};

/** Every airport with a page, alphabetically. */
export const airportsPage = (airports, i18n = ENGLISH, month = null) => {
  const { t, tn } = i18n;
  const n = airports.length;
  return directoryPage(
    i18n,
    "/airports",
    t("All airports"),
    dated(
      i18n,
      month,
      tn(
        "Every airport in the Americas with nonstop flights: {n} airport, with its destinations and airlines on a map.",
        "Every airport in the Americas with nonstop flights: {n} airports, each with its destinations and airlines on a map.",
        n,
      ),
    ),
    tn(
      "Direct flights from {n} airport in the Americas. Pick one to see where it flies.",
      "Direct flights from {n} airports in the Americas. Pick one to see where it flies.",
      n,
    ),
    list(
      airports
        .map(({ properties: p }) => ({ p, text: p.Name }))
        .sort(byText)
        .map(
          ({ p }) =>
            `${link(i18n.href(`/${p.IATA}`), `${p.Name} (${p.IATA})`)}: ${destinations(i18n, p.destinations)}`,
        ),
    ),
  );
};

/** Every airline with a page, alphabetically: `airlines` are `{ code, name, airports }`. */
export const airlinesPage = (airlines, i18n = ENGLISH, month = null) => {
  const { t, tn } = i18n;
  const n = airlines.length;
  return directoryPage(
    i18n,
    "/airlines",
    t("All airlines"),
    dated(
      i18n,
      month,
      tn(
        "{n} airline flies direct routes in the Americas. See every nonstop route it flies, on a map.",
        "{n} airlines fly direct routes in the Americas. See every nonstop route each one flies, on a map.",
        n,
      ),
    ),
    tn(
      "{n} airline flies direct routes that touch the Americas. Pick one to see where it flies.",
      "{n} airlines fly direct routes that touch the Americas. Pick one to see where it flies.",
      n,
    ),
    list(
      airlines
        .map((a) => ({ ...a, text: a.name }))
        .sort(byText)
        .map(
          ({ code, name, airports }) =>
            `${link(i18n.href(`/airline/${code}`), `${name} (${code})`)}: ${tn("{n} airport", "{n} airports", airports)}`,
        ),
    ),
  );
};

/**
 * `/rankings`: the airports with the most nonstop destinations and with the most airlines.
 * `airports` are features with `airlines`, their airline count, added to the properties.
 */
export const rankingsPage = (airports, i18n = ENGLISH, { count = 100, month = null } = {}) => {
  const { t, tn } = i18n;
  const ranked = (by, label) =>
    list(
      airports
        .map(({ properties: p }) => ({ p, count: p[by], text: p.Name }))
        .sort(byCount)
        .slice(0, count)
        .map(
          ({ p, count: n }) =>
            `${link(i18n.href(`/${p.IATA}`), `${p.Name} (${p.IATA})`)}: ${label(n)}`,
        ),
      "ol",
    );
  return directoryPage(
    i18n,
    "/rankings",
    t("Airport rankings"),
    dated(
      i18n,
      month,
      t("The airports in the Americas with the most nonstop destinations and the most airlines."),
    ),
    t("The {n} airports with the most nonstop destinations, and the {n} with the most airlines.", {
      n: Math.min(count, airports.length),
    }),
    `<h2>${escapeHtml(t("Most nonstop destinations"))}</h2>${ranked("destinations", (n) => destinations(i18n, n))}` +
      `<h2>${escapeHtml(t("Most airlines"))}</h2>${ranked("airlines", (n) => tn("{n} airline", "{n} airlines", n))}`,
  );
};

/** The `n` closest other airports to each one, by great-circle distance: IATA to IATA codes. */
export const nearestAirports = (features, n = 5) =>
  Object.fromEntries(
    features.map((a) => [
      a.properties.IATA,
      features
        .filter((b) => b !== a)
        .map((b) => ({
          code: b.properties.IATA,
          miles: distanceMiles(a.geometry.coordinates, b.geometry.coordinates),
        }))
        .sort((x, y) => x.miles - y.miles)
        .slice(0, n)
        .map((b) => b.code),
    ]),
  );

/** The home page: the app's own head tags in this language, and links to the busiest airports after #root. */
export const homePage = (airports = [], i18n = ENGLISH, count = 30, articles = []) => {
  const { t } = i18n;
  const description = t(
    "A flight route map of every direct flight between airports in the Americas. Pick an airport to see where it flies nonstop and which airlines fly each route.",
  );
  return page(i18n, "/", {
    path: "",
    title: t("Flight Atlas: direct flight route map of the Americas"),
    description,
    heading: homeHeading(i18n),
    summary: description,
    imageAlt: t(
      "Flight Atlas: a map of direct flight routes from Kansas City across the Americas.",
    ),
    section: airports.length
      ? section(
          t("Busiest airports"),
          t("Direct flight routes from the airports in the Americas with the most destinations."),
          list(
            airports
              .slice(0, count)
              .map(
                ({ properties: p }) =>
                  `${link(i18n.href(`/${p.IATA}`), `${p.Name} (${p.IATA})`)}: ${destinations(i18n, p.destinations)}`,
              ),
          ) +
            (articles.length
              ? `<div class="articles"><h2>${escapeHtml(i18n.t("Latest articles"))}</h2>${list(articles.slice(0, 3).map(articleLink))}</div>`
              : ""),
          "/",
          i18n,
        )
      : "",
    data: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: `${SITE_URL}${i18n.href("/")}`,
      publisher: PUBLISHER,
      author: AUTHOR,
      description: t("Every direct flight route between airports in the Americas, on a map."),
      inLanguage: i18n.tag,
    },
  });
};

const setAttr = (html, pattern, value) => {
  if (!pattern.test(html)) throw new Error(`Template is missing ${pattern}`);
  return html.replace(pattern, `$1${escapeHtml(value)}$2`);
};

/** Copies the built index.html with the page's own head tags and a text summary inside #root. */
export const renderPage = (template, page) => {
  let html = template.replace(
    /<title\s*>[^<]*<\/title\s*>/,
    `<title>${escapeHtml(page.title)}</title>`,
  );
  html = html.replace(/<html lang="[^"]*">/, `<html lang="${page.tag}">`);
  html = html.replace(
    /<noscript\s*>[^<]*<\/noscript\s*>/,
    `<noscript>${escapeHtml(page.noscript)}</noscript>`,
  );
  html = setAttr(html, /(<meta\s+name="description"\s+content=")[^"]*(")/, page.description);
  html = setAttr(html, /(<meta\s+property="og:description"\s+content=")[^"]*(")/, page.description);
  html = setAttr(html, /(<meta\s+property="og:title"\s+content=")[^"]*(")/, page.title);
  html = setAttr(html, /(<meta\s+property="og:url"\s+content=")[^"]*(")/, page.url);
  html = setAttr(html, /(<link\s+rel="canonical"\s+href=")[^"]*(")/, page.url);
  html = setAttr(html, /(<meta\s+property="og:image:alt"\s+content=")[^"]*(")/, page.imageAlt);
  html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script type="application/ld+json">${jsonLd(page.data)}</script>`,
  );
  // Bing reads the language from content-language more than from hreflang.
  const tags = [
    `<meta http-equiv="content-language" content="${page.tag}" />`,
    `<meta property="og:locale" content="${OG_LOCALES[page.locale]}" />`,
  ];
  if (page.published) {
    html = setAttr(html, /(<meta\s+property="og:type"\s+content=")[^"]*(")/, "article");
    tags.push(
      `<meta property="article:published_time" content="${page.published}" />`,
      `<meta property="article:modified_time" content="${page.lastmod}" />`,
    );
  }
  if (page.feed) {
    tags.push(`<link rel="alternate" type="application/rss+xml" href="${SITE_URL}${page.feed}" />`);
  }
  if (page.noindex) tags.push('<meta name="robots" content="noindex" />');
  else {
    for (const l of page.locales ?? LOCALES) {
      if (l !== page.locale) {
        tags.push(`<meta property="og:locale:alternate" content="${OG_LOCALES[l]}" />`);
      }
    }
    for (const { hreflang, href } of alternates(page.route, page.locales, page.routes)) {
      tags.push(`<link rel="alternate" hreflang="${hreflang}" href="${href}" />`);
    }
  }
  html = html.replace("</head>", `${tags.join("\n")}\n</head>`);
  if (page.noApp) {
    html = html.replace(/<script type="module"[^>]*><\/script>/, "");
    return html.replace('<div id="root"></div>', `<div id="root">${page.section}</div>`);
  }
  return html.replace(
    '<div id="root"></div>',
    `<div id="root"${page.month ? ` data-month="${page.month}"` : ""}${page.blogHref ? ` data-blog="${page.blogHref}"` : ""}><main><h1>${escapeHtml(page.heading)}</h1><p>${escapeHtml(page.summary)}</p></main></div>${page.section ?? ""}`,
  );
};

const REPOSITORY = "https://github.com/winstonhoyle/flight-atlas";

/**
 * What the site is, how it is made and what it misses, as [heading, sentences] for /about and
 * /llms.txt. `{errors}` and `{github}` mark links; `stats` is `{ airports, airlines, month }`.
 */
const aboutText = (i18n, stats) => {
  const { t } = i18n;
  return [
    [
      null,
      [
        t(
          "Flight Atlas maps every direct flight route that touches an airport in the Americas, built each month from the Airlines and destinations tables on English Wikipedia.",
        ),
        t("Flight Atlas (flightatlas.io) is not connected to other sites named Flight Atlas."),
        ...(stats
          ? [
              t("The data for {month} covers {airports} airports and {airlines} airlines.", {
                ...stats,
                month: monthText(i18n, stats.month),
              }),
            ]
          : []),
      ],
    ],
    [
      t("How it's made"),
      [
        t(
          "On the first of each month a scraper reads Wikipedia's lists of airports in the United States, Canada, Mexico, Central America, the Caribbean and South America, then each airport's Airlines and destinations table.",
        ),
        t("The routes go to a free API that the map and these pages read."),
      ],
    ],
    [
      t("Coverage"),
      [
        t("Routes from those airports, and the airports elsewhere in the world they fly to."),
        t(
          "A page for an airport outside the Americas lists only its routes to and from the Americas.",
        ),
      ],
    ],
    [
      t("Limits"),
      [
        t(
          "The routes are what Wikipedia lists, not airline schedules, so a route can be missing, out of date or seasonal.",
        ),
        t("Pages the scraper couldn't fully read are listed under {errors}."),
      ],
    ],
    [
      t("Who makes it"),
      [
        t("Flight Atlas is made by Winston Hoyle. The code is open source on {github}."),
        t("To fix a route, edit the airport's Wikipedia page; the next month's data picks it up."),
      ],
    ],
  ];
};

/** `/about`: a plain page, in every language. `stats` is `{ airports, airlines, month }`, or null. */
export const aboutPage = (i18n = ENGLISH, stats = null) => {
  const { t } = i18n;
  const route = "/about";
  const title = `${t("About Flight Atlas")} | ${SITE_NAME}`;
  const links = (text) =>
    escapeHtml(text)
      .replace("{errors}", link(i18n.href("/errors"), t("data problems")))
      .replace("{github}", link(REPOSITORY, "GitHub"));
  const [[, intro], ...parts] = aboutText(i18n, stats);
  return page(i18n, route, {
    path: "about",
    noApp: true,
    title,
    description: intro[0],
    heading: t("About Flight Atlas"),
    summary: intro[0],
    section: section(
      t("About Flight Atlas"),
      "",
      `<p>${intro.map(links).join(" ")}</p>` +
        parts
          .map(
            ([heading, sentences]) =>
              `<h2>${escapeHtml(heading)}</h2><p>${sentences.map(links).join(" ")}</p>`,
          )
          .join(""),
      route,
      i18n,
      "h1",
    ),
    data: graph(i18n, `${SITE_URL}${i18n.href(route)}`, title, stats?.month, [
      [t("About Flight Atlas"), route],
    ]),
  });
};

/** /llms.txt: the about text and the site's URL patterns, in English, for AI assistants. */
export const llmsTxt = (stats = null, articles = []) => {
  const markdown = (text) =>
    text
      .replace("{errors}", `[data problems](${SITE_URL}/errors)`)
      .replace("{github}", `[GitHub](${REPOSITORY})`);
  const [[, intro], ...parts] = aboutText(ENGLISH, stats);
  return `# ${SITE_NAME}

> ${intro.map(markdown).join(" ")}

${parts.map(([heading, sentences]) => `## ${heading}\n\n${sentences.map(markdown).join(" ")}\n`).join("\n")}
## Pages

- [Flight route map](${SITE_URL}/): the interactive map
- [About](${SITE_URL}/about)
- [All airports](${SITE_URL}/airports): every airport with a page
- Airport: ${SITE_URL}/ATL (IATA code), with its nonstop destinations and airlines
- Airline: ${SITE_URL}/airline/DL (IATA code), with every airport it flies nonstop from
${articles.length ? `- [Blog](${SITE_URL}/blog): articles on route changes, with a feed at ${SITE_URL}${FEED}\n` : ""}- Languages: English at /, Spanish at /es/, French at /fr/, Portuguese at /pt/
- [Sitemap](${SITE_URL}/sitemap.xml)

${articles.length ? `## Articles\n\n${articles.map((a) => `- [${a.title}](${SITE_URL}${articlePath(a)}), ${a.date}${articleLang(a) === DEFAULT_LOCALE ? "" : ` (${LOCALE_NAMES[articleLang(a)]})`}: ${a.description}`).join("\n")}\n\n` : ""}## API

- [API reference](${SITE_URL}/docs): free JSON API, no key; \`/airports\`, \`/airlines\`, \`/routes\`, \`/available_months\` and \`/problems\` at https://api.flightatlas.io
- [OpenAPI description](${SITE_URL}/openapi.yaml)
- [Source code](${REPOSITORY}), Apache License 2.0
`;
};

/** Each route in every language it has, with links to its other languages. `locales` limits one to fewer. */
export const sitemapXml = (entries, lastmod) => {
  const urls = entries.flatMap(({ route, locales = LOCALES, routes, lastmod: own = lastmod }) =>
    locales.map((locale) => {
      const links = alternates(route, locales, routes)
        .map(
          ({ hreflang, href }) =>
            `\n    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`,
        )
        .join("");
      return `  <url>\n    <loc>${SITE_URL}${routeIn(route, locale, routes)}</loc>\n    <lastmod>${own}</lastmod>${locales.length > 1 ? links : ""}\n  </url>`;
    }),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
};
