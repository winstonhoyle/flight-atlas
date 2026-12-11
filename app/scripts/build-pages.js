import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_LOCALE, LOCALES, withLocale } from "../src/i18n/translate.js";
import { monthKey } from "../src/utils/monthLinks.js";
import { groupBy } from "../src/utils/groupBy.js";
import { BLOG_DIR, loadBlog } from "./blog.js";
import { loadData } from "./data.js";
import { translatorFor } from "./i18n.js";
import { INDEXNOW_KEY } from "./indexnow.js";
import {
  aboutPage,
  changesIndexPage,
  changesPage,
  departedAirlinePage,
  departedAirportPage,
  airlinePage,
  airlinesPage,
  airportPage,
  airportsPage,
  articlePage,
  blogPage,
  errorsPage,
  homePage,
  newsXml,
  llmsTxt,
  rankingsPage,
  routePage,
  notFoundPage,
  renderPage,
  rssXml,
  sitemapXml,
  ENGLISH,
  MIN_DESCRIPTION,
  shortDescriptions,
} from "./pages.js";

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");

/** ATL.html, not ATL/index.html: Pages serves it at /ATL, where a folder would redirect to /ATL/. */
const fileFor = (locale, filePath) =>
  path.join(DIST, locale === DEFAULT_LOCALE ? "" : locale, `${filePath || "index"}.html`);

const write = (file, html) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
};

/** Every page of the site in one language. */
const pagesIn = (i18n, data, articles) => {
  const pages = [errorsPage(i18n), aboutPage(i18n, data?.stats)];
  for (const article of articles) {
    const others = articles.filter((a) => a !== article);
    pages.push(articlePage(article, data?.names, data?.airlines, i18n, others));
  }
  if (articles.length) pages.push(blogPage(articles, i18n, i18n.blogLocales));
  if (!data) return [homePage([], i18n), ...pages];
  const news = (kind, code) => articles.filter((a) => a[kind].includes(code));
  const { listed, linked, month, changes, names, airlines, coords } = data;
  const bySrc = groupBy(data.rows, (r) => r[1]);
  const byDst = groupBy(data.rows, (r) => r[2]);
  const byAirline = groupBy(data.rows, (r) => r[0]);
  for (const feature of listed) {
    pages.push(
      airportPage(feature, bySrc.get(feature.properties.IATA), names, airlines, i18n, {
        month,
        inbound: byDst.get(feature.properties.IATA),
        nearby: data.nearby[feature.properties.IATA],
        changes,
        news: news("airports", feature.properties.IATA),
      }),
    );
  }
  for (const [code, name] of Object.entries(linked)) {
    pages.push(
      airlinePage(code, name, byAirline.get(code), names, i18n, {
        month,
        coords,
        changes,
        news: news("airlines", code),
      }),
    );
  }
  for (const { feature, last } of data.departed.airports) {
    const rows = last.rows.filter((r) => r[1] === feature.properties.IATA);
    const articlesHere = news("airports", feature.properties.IATA);
    pages.push(
      departedAirportPage(feature, rows, last, month, names, airlines, i18n, articlesHere),
    );
  }
  for (const { code, name, last } of data.departed.airlines) {
    const rows = last.rows.filter((r) => r[0] === code);
    pages.push(
      departedAirlinePage(
        code,
        name,
        rows,
        last,
        data.rows,
        month,
        names,
        airlines,
        i18n,
        news("airlines", code),
      ),
    );
  }
  if (i18n.locale === DEFAULT_LOCALE) {
    const features = Object.fromEntries(listed.map((f) => [f.properties.IATA, f]));
    for (const [src, dst] of data.routePages) {
      pages.push(
        routePage(
          features[src],
          features[dst],
          bySrc.get(src).filter((r) => r[2] === dst),
          names,
          linked,
          i18n,
          {
            month,
          },
        ),
      );
    }
  }
  for (const changes of data.history) pages.push(changesPage(changes, names, airlines, i18n));
  if (data.history.length) pages.push(changesIndexPage(data.history, i18n));
  pages.push(airportsPage(listed, i18n, month));
  pages.push(
    rankingsPage(
      listed.map((f) => ({
        ...f,
        properties: {
          ...f.properties,
          airlines: new Set(bySrc.get(f.properties.IATA)?.map((r) => r[0])).size,
        },
      })),
      i18n,
      { month },
    ),
  );
  pages.push(
    airlinesPage(
      Object.entries(linked).map(([code, name]) => ({
        code,
        name,
        airports: new Set(byAirline.get(code)?.map((r) => r[1])).size,
      })),
      i18n,
      month,
    ),
  );
  return [homePage(listed, i18n, undefined, articles), ...pages];
};

const main = async () => {
  const template = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
  const data = await loadData();
  if (!data && process.env.REQUIRE_DATA) {
    throw new Error("pages: no data, and REQUIRE_DATA is set, so this build must not be deployed");
  }
  const drafts = Boolean(process.env.DRAFTS);
  if (drafts && process.env.REQUIRE_DATA) {
    throw new Error(
      "pages: REQUIRE_DATA is for builds that deploy, and drafts must not be deployed",
    );
  }
  const articles = loadBlog(BLOG_DIR, data, {
    drafts,
    dropMaps: process.env.GITHUB_EVENT_NAME === "schedule",
  });
  let count = 0;
  let english = [];
  const short = [];
  // Each page once, from its first language; the sitemap gives its other languages as alternates.
  const indexed = [];
  const postsIn = (locale) => articles.filter((a) => a.lang === locale);
  const blogLocales = LOCALES.filter((l) => postsIn(l).length);
  // The blog the app links: the language's own, else English's, else any.
  const blogFor = (locale) => {
    const l = [locale, DEFAULT_LOCALE, ...blogLocales].find((x) => blogLocales.includes(x));
    return l && withLocale("/blog", l);
  };
  const published = articles.filter((a) => !a.draft);

  for (const locale of LOCALES) {
    // A language's blog has only the articles written in it; without any, no page links to one.
    const posts = postsIn(locale);
    const i18n = {
      ...translatorFor(locale),
      blog: posts.length > 0,
      blogLocales,
      blogHref: blogFor(locale),
    };
    const pages = pagesIn(i18n, data, posts);
    if (locale === DEFAULT_LOCALE) english = pages;
    short.push(...shortDescriptions(pages).map((p) => withLocale(p.route, locale)));
    indexed.push(...pages.filter((p) => !p.noindex && (p.locales ?? LOCALES)[0] === locale));
    for (const page of pages) write(fileFor(locale, page.path), renderPage(template, page));
    const feed = published.filter((a) => a.lang === locale);
    if (posts.length) {
      write(path.join(DIST, withLocale("/blog/rss.xml", locale)), rssXml(feed, i18n));
    }
    // What functions/_middleware.js serves for /ATL/DFW and /ATL/airline/DL, which have no file of their own.
    const shell = { ...homePage([], i18n), noindex: true };
    write(fileFor(locale, "app"), renderPage(template, shell));
    count += pages.length + 1;
  }
  write(
    fileFor(DEFAULT_LOCALE, "404"),
    renderPage(
      template,
      notFoundPage({
        ...ENGLISH,
        blog: blogLocales.includes(DEFAULT_LOCALE),
        blogHref: blogFor(DEFAULT_LOCALE),
      }),
    ),
  );
  if (articles.length) {
    const script = fileURLToPath(new URL("sortTables.js", import.meta.url));
    fs.copyFileSync(script, path.join(DIST, "sort-tables.js"));
  }
  write(path.join(DIST, "news-sitemap.xml"), newsXml(published));

  const entries = [
    ...indexed.map((p) => ({
      route: p.route,
      locales: p.locales,
      routes: p.routes,
      lastmod: p.lastmod,
    })),
    { route: "/docs", locales: [DEFAULT_LOCALE] },
  ];
  fs.writeFileSync(
    path.join(DIST, "sitemap.xml"),
    sitemapXml(entries, data?.lastmod ?? new Date().toISOString().slice(0, 10)),
  );
  for (const { from, to, added, lost, waiting, unreadable } of data?.history ?? []) {
    write(
      path.join(DIST, "data", "changes", `${monthKey(to)}.json`),
      JSON.stringify({ from: monthKey(from), to: monthKey(to), added, lost, waiting, unreadable }),
    );
  }
  fs.writeFileSync(path.join(DIST, "llms.txt"), llmsTxt(data?.stats, published));
  fs.writeFileSync(path.join(DIST, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);
  const urls = entries.reduce((n, e) => n + (e.locales ?? LOCALES).length, 0);
  if (short.length) {
    // shortcut: a warning while the airport and airline templates are frozen; make it an error once they pass.
    console.warn(
      `pages: ${short.length} indexed pages have descriptions under ${MIN_DESCRIPTION} characters, e.g. ${short.slice(0, 5).join(", ")}`,
    );
  }
  console.log(
    `pages: ${count + 1} pages in ${LOCALES.length} languages (${english.filter((p) => p.noindex).length} noindex in English) and a sitemap of ${urls} URLs`,
  );
};

await main();
