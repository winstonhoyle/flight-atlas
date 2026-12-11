// The ```map block of an article: a map of some routes, and the same routes as a list.
import { groupBy } from "../src/utils/groupBy.js";
import { ROUTE_CHANGES, monthsQuery, parseMonthKey, parseMonths } from "../src/utils/monthLinks.js";
import { combineChanges, pairKey, uniqueRoutes } from "../src/utils/routeDiff.js";
import { serviceLabels } from "../src/utils/routeRows.js";
import { historyBetween } from "./data.js";
import { mapSvg } from "./mapSvg.js";
import { ENGLISH, airlineLink, airportText, escapeHtml, link, list, monthText } from "./pages.js";
import { airlinesOnPair } from "./rankChanges.js";

const SUBJECTS = ["airline", "airport", "route"];
const FIELDS = ["show", ...SUBJECTS, "from", "to", "caption"];

/** The rows a link's months show, or null when the data doesn't have those months. */
export const rowsShown = (search, { months, history }) => {
  const view = parseMonths(search);
  if (search && !view) return null;
  if (!view) return months.values().next().value;
  if (view.month) return months.get(view.month) ?? null;
  if (!months.has(view.from) || !months.has(view.to)) return null;
  return combineChanges(historyBetween(history, view.from, view.to))[view.show];
};

const parseBlock = (text) => {
  const fields = {};
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const [, name, value] = /^(\w+):\s*(.+?)\s*$/.exec(line) ?? [];
    if (!FIELDS.includes(name)) throw new Error(`a map block can't have the line "${line}"`);
    if (Object.hasOwn(fields, name)) throw new Error(`a map block has "${name}" twice`);
    fields[name] = value;
  }
  for (const name of ["show", "to", "caption"]) {
    if (!fields[name]) throw new Error(`a map block needs "${name}"`);
  }
  const { show, from, to } = fields;
  const current = show === "current";
  if (!current && !ROUTE_CHANGES.includes(show)) {
    throw new Error('a map block\'s "show" must be added, lost or current');
  }
  if (SUBJECTS.filter((name) => fields[name]).length !== 1) {
    throw new Error("a map block needs one airline, airport or route");
  }
  if (current && from) throw new Error('a map block of current routes has no "from"');
  const search = monthsQuery(current ? { month: to } : { from: from ?? "", to, show });
  if (!parseMonthKey(to) || !parseMonths(search)) {
    throw new Error('a map block needs "to", and unless it is current an earlier "from"');
  }
  return { ...fields, search };
};

/** What the block is about: its path on the map, which rows are its own, and the airport listed first. */
const subjectOf = ({ airline, airport, route }, { placeNames, airlines }) => {
  const known = (codes, table) => {
    const unknown = codes.filter((code) => !Object.hasOwn(table, code));
    if (unknown.length) throw new Error(`a map block has an unknown code: ${unknown.join(", ")}`);
  };
  if (airline) {
    known([airline], airlines);
    return { path: `/airline/${airline}`, own: (row) => row[0] === airline };
  }
  if (airport) {
    known([airport], placeNames);
    const own = ([, src, dst]) => src === airport || dst === airport;
    return { path: `/${airport}`, own, home: airport };
  }
  const ends = route.split("-");
  if (ends.length !== 2)
    throw new Error('a map block\'s "route" must be two codes, such as JFK-LGW');
  known(ends, placeNames);
  return {
    path: `/${ends.join("/")}`,
    own: ([, src, dst]) => ends.includes(src) && ends.includes(dst) && src !== dst,
    home: ends[0],
  };
};

/**
 * The block as HTML, in the article's language. `known` is `siteData`. Throws when a field or code is
 * wrong, a month isn't in the data, or nothing matches.
 */
export const mapBlock = (text, known, warn = () => {}, i18n = ENGLISH) => {
  const { t } = i18n;
  const monthName = (key) => monthText(i18n, parseMonthKey(key));
  const block = parseBlock(text);
  const { show, airline, from, to, caption, search } = block;
  const { placeNames, airlines, coords, months } = known;
  const { path, own, home } = subjectOf(block, known);
  const shown = rowsShown(search, known);
  if (!shown) throw new Error(`a map block has a month that isn't in the data: ${search}`);
  // A pair is seasonal if either page says so.
  const rows = uniqueRoutes(
    shown.filter(own).toSorted((a, b) => Boolean(b[3]) - Boolean(a[3])),
  ).map((row) => (row[2] === home ? [row[0], row[2], row[1], ...row.slice(3)] : row));
  if (!rows.length) throw new Error(`a map block matches no routes: ${path}${search}`);

  const pairs = [...groupBy(rows, ([, src, dst]) => pairKey(["", src, dst])).values()];
  const drawable = pairs.filter(([[, ...row]]) => row.slice(0, 2).every((c) => coords[c]));
  if (drawable.length < pairs.length) {
    const missing = new Set(pairs.flatMap(([row]) => row.slice(1, 3).filter((c) => !coords[c])));
    warn(`a map leaves out airports with no coordinates: ${[...missing].join(", ")}`);
  }
  if (!drawable.length) throw new Error("a map block has no route with coordinates to draw");
  const lines = drawable.map((group) => ({
    ends: group[0].slice(1, 3),
    dashed: group.every((row) => row[3]),
  }));

  const place = (code) => airportText(code, placeNames);
  const airlineName = (code) => airlines[code] ?? code;
  const linkTo = (code, query) => airlineLink(code, airlines, i18n, query);
  const labels = serviceLabels(t);

  const newestFirst = [...months.keys()].filter((key) => key <= to);
  const listings = new Map(
    newestFirst.map((key) => [key, groupBy(months.get(key).filter(own), pairKey)]),
  );
  const listing = (key, row) => listings.get(key).get(pairKey(row)) ?? [];
  /** A route's map in a month that has it: a new route's first, a lost one's last. */
  const routeLink = (row) => {
    const label = `${place(row[1])} – ${place(row[2])}`;
    const has = (key) => listing(key, row).length;
    const month =
      show === "added"
        ? newestFirst.filter((key) => key > from).findLast(has)
        : newestFirst.find(has);
    if (!month) return escapeHtml(label);
    const listed = listing(month, row);
    const [, src, dst] = listed.find((r) => r[1] === row[1]) ?? listed[0];
    return link(`${i18n.href(`/${src}/${dst}`)}${monthsQuery({ month })}`, label);
  };
  const still = airlinesOnPair(months.get(to));
  const item = (group) => {
    const flown = group
      .toSorted((a, b) => airlineName(a[0]).localeCompare(airlineName(b[0])))
      .map((row) =>
        airline
          ? (labels[row[3]] ?? "")
          : linkTo(row[0], search) + (row[3] ? ` (${labels[row[3]]})` : ""),
      )
      .join(", ");
    const gone = group.map((row) => row[0]);
    const others = still(group[0]).filter((code) => !gone.includes(code));
    const left = others.length
      ? escapeHtml(t("Still listed: {airlines}")).replace(
          "{airlines}",
          others.map((code) => linkTo(code, monthsQuery({ month: to }))).join(", "),
        )
      : escapeHtml(t("No airline is listed on it now"));
    return (
      routeLink(group[0]) +
      (flown && `${airline ? ", " : ": "}${flown}`) +
      (show === "lost" ? `. ${left}.` : "")
    );
  };
  const byPlace = ([[, a, b]], [[, c, d]]) =>
    place(a).localeCompare(place(c)) || place(b).localeCompare(place(d));

  const label = escapeHtml(caption);
  const period =
    show === "current"
      ? monthName(to)
      : t("{from} to {to}", { from: monthName(from), to: monthName(to) });
  const notes = [
    /[.!?]$/.test(label) ? label : `${label}.`,
    ...(lines.some((l) => l.dashed)
      ? [escapeHtml(t("Dashed routes are seasonal or charter."))]
      : []),
    escapeHtml(t("From {wikipedia}, {period}.", { period })).replace(
      "{wikipedia}",
      link(i18n.href("/about"), escapeHtml(t("Wikipedia’s airport pages"))),
    ),
    link(escapeHtml(`${i18n.href(path)}${search}`), escapeHtml(t("Open this map"))),
  ];
  return (
    `<figure class="map"><div class="scroll" role="region" aria-label="${label}" tabindex="0">` +
    `${mapSvg(lines, coords, caption)}</div><figcaption>${notes.join(" ")}</figcaption></figure>\n` +
    `<details><summary>${escapeHtml(pairs.length === 1 ? t("Show the route") : t("Show the {n} routes", { n: pairs.length }))}</summary>${list(pairs.toSorted(byPlace).map(item))}</details>\n`
  );
};
