// Prints the numbers behind a month's route changes, for the owner to read. Writes nothing.
//   make stories FROM=2026-11 TO=2026-12 [CSV=1] [LEADS=F9]
import { fileURLToPath } from "node:url";
import { groupBy } from "../src/utils/groupBy.js";
import { monthIndex, monthKey, parseMonthKey } from "../src/utils/monthLinks.js";
import {
  changeProblems,
  combineChanges,
  newProblems,
  routeChanges,
  uniqueRoutes,
} from "../src/utils/routeDiff.js";
import { serviceLabels } from "../src/utils/routeRows.js";
import { airportNames, fetchRetrying, historyBetween, loadSnapshots, siteData } from "./data.js";
import { monthStart } from "./pages.js";
import { rankChanges } from "./rankChanges.js";

const WIKI_API = "https://en.wikipedia.org/w/api.php";
// The scraper's, from ecs/create_routes.py.
const USER_AGENT = "FlightAtlasBot/1.0 (https://github.com/winstonhoyle)";
const MAX_TITLES = 50;

/** The two snapshots to compare, by "2026-11" keys; the two newest by default. `snapshots` are newest first. */
export const chosen = (snapshots, fromKey, toKey) => {
  const find = (key) => {
    if (!parseMonthKey(key)) throw new Error(`"${key}" isn't a month such as 2026-11`);
    const found = snapshots.find((s) => monthKey(s) === key);
    if (!found) {
      throw new Error(`no data for ${key}; there is ${snapshots.map(monthKey).join(", ")}`);
    }
    return found;
  };
  const to = toKey ? find(toKey) : snapshots[0];
  const from = fromKey ? find(fromKey) : snapshots.find((s) => monthKey(s) < monthKey(to));
  if (!from) throw new Error(`no month before ${monthKey(to)}`);
  if (monthKey(from) >= monthKey(to)) throw new Error("FROM must be before TO");
  return { from, to };
};

const monthsWaiting = (since, to) => monthIndex(to) - monthIndex(since) + 1;

/** Everything the tables print, for two snapshots; `history` is `siteData`'s, newest first. */
export const storyData = (from, to, history) => {
  const months = historyBetween(history, monthKey(from), monthKey(to));
  const changes = combineChanges(months);
  const raw = routeChanges(from.rows, to.rows);
  const { waiting } = months.at(-1);
  const suspects = newProblems(from.problems, to.problems);
  const changed = uniqueRoutes([changes, raw].flatMap((c) => [...c.added, ...c.lost]));
  const touched = changed.filter((row) => changeProblems([row], suspects).length);
  const ranked = rankChanges(changes, from.rows, to.rows);
  const rawRanked = rankChanges(raw, from.rows, to.rows);
  const rows = (kind, ends) => {
    const rawByCode = new Map(rawRanked[kind].map((r) => [r.code, r]));
    return ranked[kind].map((subject) => {
      const own = (row) => row.slice(...ends).includes(subject.code);
      const waits = waiting.filter(({ row }) => own(row));
      return {
        ...subject,
        rawAdded: rawByCode.get(subject.code).added.total,
        rawLost: rawByCode.get(subject.code).lost.total,
        newProblems: touched.filter(own).length,
        waiting: waits.length,
        longestWait: Math.max(0, ...waits.map((w) => monthsWaiting(w.since, to))),
      };
    });
  };
  const abandoned = ranked.airlines
    .flatMap((a) => a.lost.routes)
    .filter(({ others }) => !others.length);
  const gone = [...groupBy(abandoned, ({ row: [, a, b] }) => [a, b].sort().join("–"))].map(
    ([pair, routes]) => ({ pair, rows: routes.map(({ row }) => row) }),
  );
  return {
    airlines: rows("airlines", [0, 1]),
    airports: rows("airports", [1, 3]),
    waiting,
    unreadable: [...changes.unreadable.added, ...changes.unreadable.lost],
    changed,
    gone,
  };
};

const SUBJECT_COLUMNS = [
  "Code",
  "Name",
  "Added",
  "Added year-round",
  "Added seasonal/charter",
  "Lost",
  "Lost year-round",
  "Lost seasonal/charter",
  "Pairs before",
  "Raw added",
  "Raw lost",
  "On a new problem",
  "Waiting",
  "Months waiting, longest",
];

const subjectTable = (title, subjects, names) => {
  const rows = subjects
    .toSorted(
      (a, b) =>
        b.added.total + b.lost.total - (a.added.total + a.lost.total) ||
        b.rawAdded + b.rawLost - (a.rawAdded + a.rawLost) ||
        (names[a.code] ?? a.code).localeCompare(names[b.code] ?? b.code),
    )
    .map((s) => [
      s.code,
      names[s.code] ?? "",
      s.added.total,
      s.added.yearRound,
      s.added.seasonal,
      s.lost.total,
      s.lost.yearRound,
      s.lost.seasonal,
      s.before,
      s.rawAdded,
      s.rawLost,
      s.newProblems,
      s.waiting,
      s.longestWait,
    ]);
  return { title, columns: SUBJECT_COLUMNS, rows };
};

/** Codes one month's names have and the other's don't. */
const missing = (names, other) =>
  Object.entries(names).filter(([code]) => !Object.hasOwn(other, code));

const SERVICES = serviceLabels((text) => text);

/** The tables to print, as `{ title, columns, rows }`. `lastEdits` maps an airport to its page's last edit. */
export const tables = (data, from, to, { names, airlines }, lastEdits = {}) => {
  const [fromNames, toNames] = [from, to].map(airportNames);
  const change = (title, entries) => ({ title, columns: ["Code", "Name"], rows: entries });
  return [
    subjectTable("Airlines", data.airlines, airlines),
    subjectTable("Airports", data.airports, names),
    change("Airlines new to the data", missing(to.linked, from.linked)),
    change("Airlines gone from the data", missing(from.linked, to.linked)),
    change("Airports new to the data", missing(toNames, fromNames)),
    change("Airports gone from the data", missing(fromNames, toNames)),
    {
      title: "Pairs no airline is listed on any more",
      columns: ["Pair", "Was flown by", "Service"],
      rows: data.gone.map((g) => [
        g.pair,
        g.rows.map(([code]) => airlines[code] ?? code).join(", "),
        g.rows.map((row) => SERVICES[row[3]] ?? "Year-round").join(", "),
      ]),
    },
    {
      title: "Waiting pairs",
      columns: ["Airline", "Pair", "Service", "Was", "Listed by", "Months waiting", "Last edits"],
      rows: data.waiting.map(({ row: [airline, a, b, service], was, listedBy, since }) => [
        airlines[airline] ?? airline,
        `${a}–${b}`,
        SERVICES[service] ?? "Year-round",
        was,
        listedBy,
        monthsWaiting(since, to),
        [a, b]
          .filter((code) => lastEdits[code])
          .map((code) => `${code} ${lastEdits[code]}`)
          .join(", "),
      ]),
    },
  ];
};

// Names and edit summaries come from Wikipedia: no terminal codes, and no line breaks.
const plain = (value) => String(value ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ");

/** A spreadsheet runs a cell that starts like a formula, so text that does gets a leading quote. */
const csvCell = (value) => {
  const text = plain(value);
  const safe = typeof value === "string" && /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

export const printed = ({ title, columns, rows }, csv) => {
  if (csv) return [[title], columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
  const cells = [columns, ...rows].map((row) => row.map(plain));
  const widths = columns.map((_, i) => Math.max(...cells.map((row) => row[i].length)));
  const isNumber = columns.map((_, i) => rows.length > 0 && typeof rows[0][i] === "number");
  const lines = cells.map((row) =>
    row
      .map((cell, i) => (isNumber[i] ? cell.padStart(widths[i]) : cell.padEnd(widths[i])))
      .join("  ")
      .trimEnd(),
  );
  return [`${title} (${rows.length})`, ...lines].join("\n");
};

/** One MediaWiki answer after another: the API continues a long one with a token. */
const wikiQuery = async (params) => {
  const answers = [];
  let next = {};
  do {
    const query = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      ...params,
      ...next,
    });
    const res = await fetchRetrying(`${WIKI_API}?${query}`, { "User-Agent": USER_AGENT });
    if (!res.ok) throw new Error(`HTTP ${res.status} from Wikipedia`);
    const body = await res.json();
    if (body.error) throw new Error(`Wikipedia: ${body.error.info}`);
    if (body.query) answers.push(body.query);
    next = body.continue;
  } while (next);
  return answers;
};

const pageTitle = (url) =>
  decodeURIComponent(new URL(url).pathname.replace(/^\/wiki\//, "")).replaceAll("_", " ");

/** Each airport page's last edit, "2026-11-30", from `{ code, url }` airports. */
export const lastEditsOf = async (pages) => {
  const edits = {};
  for (let i = 0; i < pages.length; i += MAX_TITLES) {
    const asked = pages.slice(i, i + MAX_TITLES).map((p) => ({ ...p, title: pageTitle(p.url) }));
    const answers = await wikiQuery({
      prop: "revisions",
      rvprop: "timestamp",
      redirects: "1",
      titles: asked.map((p) => p.title).join("|"),
    });
    const moved = new Map(
      answers.flatMap((q) =>
        [...(q.normalized ?? []), ...(q.redirects ?? [])].map((m) => [m.from, m.to]),
      ),
    );
    const dates = new Map(
      answers.flatMap((q) =>
        (q.pages ?? [])
          .filter((p) => p.revisions)
          .map((p) => [p.title, p.revisions[0].timestamp.slice(0, 10)]),
      ),
    );
    for (const { code, title } of asked) {
      const normalized = moved.get(title) ?? title;
      edits[code] = dates.get(moved.get(normalized) ?? normalized);
    }
  }
  return edits;
};

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether an edit summary names one of these, as whole words. Codes must match case. */
export const mentions = (comment, words, codes) => {
  const found = (word, flags) =>
    new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, `u${flags}`).test(
      comment,
    );
  return words.some((word) => found(word, "i")) || codes.some((code) => found(code, ""));
};

/** "Frontier" for Frontier Airlines, as editors write it. */
const shortName = (name) =>
  name.replace(/\s+(air ?lines|airways|aerol[ií]neas|l[ií]neas a[eé]reas)$/i, "");

/** What the code names, the airports its changed or waiting routes touch, and how a summary names it. */
export const leadSubject = (code, data, { names, airlines }, features) => {
  const isAirport = Object.hasOwn(names, code);
  if (!isAirport && !Object.hasOwn(airlines, code)) {
    throw new Error(`LEADS=${code} is neither an airport nor an airline in the data`);
  }
  const rows = [...data.changed, ...data.unreadable, ...data.waiting.map((w) => w.row)].filter(
    (row) => (isAirport ? row.slice(1, 3) : row.slice(0, 1)).includes(code),
  );
  const codes = new Set(rows.flatMap((row) => row.slice(1, 3)));
  if (isAirport) codes.add(code);
  const pages = [...codes]
    .sort()
    .filter((c) => features[c]?.url)
    .map((c) => ({ code: c, url: features[c].url }));
  const name = isAirport ? names[code] : airlines[code];
  const words = isAirport ? [name, features[code]?.City] : [name, shortName(name)];
  return { name, pages, words: words.filter(Boolean) };
};

/** The edits between two dates to these pages that mention the subject, or any edit to its own page. */
export const leadsOf = async (code, { pages, words }, start, end) => {
  const leads = [];
  for (const page of pages) {
    const answers = await wikiQuery({
      prop: "revisions",
      rvprop: "ids|timestamp|comment",
      rvstart: start,
      rvend: end,
      rvdir: "newer",
      rvlimit: "max",
      redirects: "1",
      titles: pageTitle(page.url),
    });
    for (const { revid, timestamp, comment } of answers.flatMap((q) =>
      (q.pages ?? []).flatMap((p) => p.revisions ?? []),
    )) {
      if (comment && (page.code === code || mentions(comment, words, [code]))) {
        leads.push([
          timestamp.slice(0, 10),
          page.code,
          comment,
          `https://en.wikipedia.org/w/index.php?diff=${revid}`,
        ]);
      }
    }
  }
  return leads;
};

const main = async ({ FROM, TO, CSV, LEADS }) => {
  const snapshots = await loadSnapshots();
  const { from, to } = chosen(snapshots, FROM, TO);
  const site = siteData(snapshots);
  const data = storyData(from, to, site.history);
  // The newest of the pages an airport has had.
  const features = Object.fromEntries(
    snapshots.toReversed().flatMap((s) => s.listed.map(({ properties: p }) => [p.IATA, p])),
  );
  const code = LEADS?.toUpperCase();
  const subject = code ? leadSubject(code, data, site, features) : null;
  const lastEdits = subject ? await lastEditsOf(subject.pages) : {};
  const shown = tables(data, from, to, site, lastEdits);
  if (subject) {
    // The scrape runs on the first of the month, so its edits reach into that day.
    const end = `${monthStart(to)}T23:59:59Z`;
    shown.push({
      title: `Edit summaries for ${subject.name}: leads to check, not proof`,
      columns: ["Date", "Page", "Summary", "Link"],
      rows: await leadsOf(code, subject, `${monthStart(from)}T00:00:00Z`, end),
    });
  }
  console.log(
    [`Route changes, ${monthKey(from)} to ${monthKey(to)}`]
      .concat(shown.map((table) => printed(table, Boolean(CSV))))
      .join("\n\n"),
  );
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.env).catch((err) => {
    console.error(`stories: ${err.message}`);
    process.exitCode = 1;
  });
}
