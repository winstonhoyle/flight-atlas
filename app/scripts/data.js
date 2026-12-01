import { monthKey, snapshotParams } from "../src/utils/monthLinks.js";
import { monthlyChanges } from "../src/utils/routeDiff.js";
import { legsOf } from "../src/utils/routeRows.js";
import { busiestRoutes, firstPerIata, monthStart, nearestAirports } from "./pages.js";

const API_BASE = process.env.VITE_API_BASE || "https://api.flightatlas.io";

const RETRY_MS = [1000, 5000, 15000];

/** Retries what may pass: a dropped connection, a timeout, a 429 or a 5xx. Other answers are final. */
export const fetchRetrying = async (url, headers = {}, waits = RETRY_MS) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) }).catch((err) => err);
  const failed = res instanceof Error || res.status === 429 || res.status >= 500;
  if (failed && waits.length) {
    console.warn(`pages: retrying ${url} (${res.message ?? `HTTP ${res.status}`})`);
    await new Promise((done) => setTimeout(done, waits[0]));
    return fetchRetrying(url, headers, waits.slice(1));
  }
  if (res instanceof Error) throw res;
  return res;
};

const fetchJSON = async (endpoint, ifMissing) => {
  const url = new URL(endpoint, API_BASE);
  // Cloudflare may hold an old copy for a day after a scrape.
  url.searchParams.set("build", Date.now());
  const res = await fetchRetrying(url);
  if (res.status === 404 && ifMissing !== undefined) return ifMissing;
  if (!res.ok) throw new Error(`HTTP ${res.status} on ${endpoint}`);
  return res.json();
};

/**
 * The airports that get pages, as `listed`. `unlisted` ones have no routes on their own page, but other
 * pages fly there, so a map can draw them.
 */
export const placed = (features) => ({
  listed: features.filter((f) => f.properties.destinations > 0),
  unlisted: features.filter((f) => !(f.properties.destinations > 0)),
});

/** One month's data: the airports and airlines that get pages, a row per airline and route, and the problems. */
const snapshot = async ({ year, month }) => {
  const query = `?${snapshotParams({ year, month })}`;
  const [airports, airlines, routes, problems] = await Promise.all([
    fetchJSON(`/airports${query}`),
    fetchJSON(`/airlines${query}`),
    fetchJSON(`/routes${query}`),
    // Months scraped before problems.json existed have none.
    fetchJSON(`/problems${query}`, []),
  ]);
  return {
    year,
    month,
    ...placed(firstPerIata(airports.features ?? [])),
    linked: Object.fromEntries(
      Object.entries(airlines).filter(([code]) => /^[A-Z0-9]{2,3}$/.test(code)),
    ),
    rows: legsOf(routes),
    problems,
  };
};

/** Every airport and airline an earlier snapshot has and the newest doesn't, with the last snapshot that had it. */
export const departed = (snapshots) => {
  const [newest, ...earlier] = snapshots;
  const airports = new Map(newest.listed.map((f) => [f.properties.IATA, null]));
  const airlines = new Map(Object.keys(newest.linked).map((code) => [code, null]));
  for (const last of earlier) {
    for (const feature of last.listed) {
      const code = feature.properties.IATA;
      if (!airports.has(code)) airports.set(code, { feature, last });
    }
    for (const [code, name] of Object.entries(last.linked)) {
      if (!airlines.has(code)) airlines.set(code, { code, name, last });
    }
  }
  const gone = (found) => [...found.values()].filter(Boolean);
  return { airports: gone(airports), airlines: gone(airlines) };
};

/** A snapshot's airport names by code. */
export const airportNames = ({ listed }) =>
  Object.fromEntries(listed.map(({ properties: p }) => [p.IATA, p.Name]));

const withUnlisted = ({ listed, unlisted = [] }) => ({ listed: [...unlisted, ...listed] });

const airportCoords = ({ listed }) =>
  Object.fromEntries(listed.map((f) => [f.properties.IATA, f.geometry.coordinates]));

/** What the pages are built from; `snapshots` are newest first. */
export const siteData = (snapshots) => {
  const [newest] = snapshots;
  const { listed, linked, rows } = newest;
  const month = { year: newest.year, month: newest.month };
  const oldestFirst = snapshots.toReversed();
  // Newest first: each month's changes from the month before it.
  const history = monthlyChanges(oldestFirst).reverse();
  return {
    listed,
    linked,
    rows,
    month,
    stats: { airports: listed.length, airlines: Object.keys(linked).length, month },
    lastmod: monthStart(month),
    months: new Map(snapshots.map((s) => [monthKey(s), s.rows])),
    changes: history[0],
    history,
    departed: departed(snapshots),
    // Changes and departed pages name airports and airlines the newest month may not have.
    names: Object.assign({}, ...oldestFirst.map(airportNames)),
    airlines: Object.assign({}, ...oldestFirst.map((s) => s.linked)),
    // With the airports that have no page, so a map can draw and name their routes.
    coords: Object.assign({}, ...oldestFirst.map(withUnlisted).map(airportCoords)),
    placeNames: Object.assign({}, ...oldestFirst.map(withUnlisted).map(airportNames)),
    nearby: nearestAirports(listed),
    routePages: busiestRoutes(
      rows,
      Object.fromEntries(listed.map((f) => [f.properties.IATA, true])),
    ),
  };
};

/** The months of `history` after one month and up to another, by "2026-11" keys, oldest first. */
export const historyBetween = (history, from, to) =>
  history.filter((m) => monthKey(m.to) > from && monthKey(m.to) <= to).reverse();

/** Every snapshot the API has, newest first. */
export const loadSnapshots = async () => {
  const months = await fetchJSON("/available_months");
  const sorted = months
    .map((m) => ({ year: Number(m.year), month: Number(m.month) }))
    .sort((a, b) => monthKey(b).localeCompare(monthKey(a)));
  if (!sorted.length) throw new Error("no months of data");
  const snapshots = [];
  for (const month of sorted) snapshots.push(await snapshot(month));
  return snapshots;
};

/** `siteData` from the API, or null while the API is unavailable. */
export const loadData = async () => {
  try {
    return siteData(await loadSnapshots());
  } catch (err) {
    console.warn(`pages: API unavailable (${err.message}); writing the home pages only`);
    return null;
  }
};
