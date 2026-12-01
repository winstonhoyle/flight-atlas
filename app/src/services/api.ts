import { monthLabel } from "@/i18n/pageText";
import { tagOf } from "@/i18n/translate";
import { snapshotParams } from "@/utils/monthLinks";
import type { MonthlyChanges } from "@/utils/routeDiff";
import { legsOf } from "@/utils/routeRows";
import type { Airlines, Airport, MonthOption, Problem, RoutePair, RouteRow } from "@/types";

export const API_BASE = import.meta.env.VITE_API_BASE || "https://api.flightatlas.io";

export { snapshotParams };

const withQuery = (path: string, params: URLSearchParams) => {
  const query = params.toString();
  return query ? `${path}?${query}` : path;
};

const fetchURL = async <T>(
  url: string,
  isValid: (data: unknown) => data is T,
  ifMissing?: T,
): Promise<T> => {
  const res = await fetch(url);
  const endpoint = url.replace(API_BASE, "");
  if (res.status === 404 && ifMissing !== undefined) return ifMissing;
  if (!res.ok) throw new Error(`HTTP error ${res.status} on ${endpoint}`);
  const data: unknown = await res.json();
  if (!isValid(data)) throw new Error(`Unexpected response from ${endpoint}`);
  return data;
};

const fetchJSON = <T>(endpoint: string, isValid: (data: unknown) => data is T, ifMissing?: T) =>
  fetchURL(`${API_BASE}${endpoint}`, isValid, ifMissing);

const isObject = (data: unknown): data is Record<string, unknown> =>
  typeof data === "object" && data !== null && !Array.isArray(data);

const isAirlines = (data: unknown): data is Airlines =>
  isObject(data) && Object.values(data).every((v) => typeof v === "string");

const isFeatureCollection = (data: unknown): data is { features: unknown[] } =>
  isObject(data) && data.type === "FeatureCollection" && Array.isArray(data.features);

const isRoutePairs = (data: unknown): data is RoutePair[] =>
  Array.isArray(data) &&
  data.every(
    (r) =>
      Array.isArray(r) &&
      r.length === 3 &&
      typeof r[0] === "string" &&
      typeof r[1] === "string" &&
      Array.isArray(r[2]) &&
      r[2].every((c) => typeof c === "string"),
  );

const isProblems = (data: unknown): data is Problem[] =>
  Array.isArray(data) &&
  data.every((p) => isObject(p) && typeof p.kind === "string" && typeof p.message === "string");

const isMonthRows = (data: unknown): data is { month: string; year: string }[] =>
  Array.isArray(data) &&
  data.every((d) => isObject(d) && typeof d.month === "string" && typeof d.year === "string");

export const fetchAirlines = async (snapshot: MonthOption | null): Promise<Airlines> => {
  const data = await fetchJSON(snapshotPath("/airlines", snapshot), isAirlines);

  const cleaned: Airlines = {};
  for (const [code, name] of Object.entries(data)) {
    cleaned[code] = name.replace(/[\r\n]+/g, " ").trim();
  }
  return cleaned;
};

const snapshotPath = (path: string, snapshot: MonthOption | null) =>
  withQuery(path, snapshotParams(snapshot));

export const fetchAirports = async (snapshot: MonthOption | null): Promise<Airport[]> => {
  const data = await fetchJSON(snapshotPath("/airports", snapshot), isFeatureCollection);
  return data.features as Airport[];
};

export const fetchRoutes = async (snapshot: MonthOption | null): Promise<RouteRow[]> =>
  legsOf(await fetchJSON(snapshotPath("/routes", snapshot), isRoutePairs));

// Months scraped before problems.json existed have none.
export const fetchProblems = (snapshot: MonthOption | null): Promise<Problem[]> =>
  fetchJSON(snapshotPath("/problems", snapshot), isProblems, []);

const isRouteRows = (data: unknown): data is RouteRow[] =>
  Array.isArray(data) &&
  data.every(
    (r) => Array.isArray(r) && r.slice(0, 3).filter((v) => typeof v === "string").length === 3,
  );

type ChangesFile = { from: string; to: string } & Pick<
  MonthlyChanges,
  "added" | "lost" | "unreadable"
>;

const isChanges = (data: unknown): data is ChangesFile =>
  isObject(data) &&
  typeof data.from === "string" &&
  isRouteRows(data.added) &&
  isRouteRows(data.lost) &&
  Array.isArray(data.unreadable) &&
  isRouteRows(data.unreadable.map((item: unknown) => isObject(item) && item.row));

/** A month's confirmed changes, which the site's build writes next to the app. */
export const fetchChanges = (month: string): Promise<ChangesFile> =>
  fetchURL(`/data/changes/${month}.json`, isChanges);

export const fetchMonths = async (): Promise<MonthOption[]> => {
  const data = await fetchJSON("/available_months", isMonthRows);
  const tag = tagOf(window.location.pathname);

  return data
    .map(({ month, year }) => ({
      label: monthLabel(tag, parseInt(year, 10), parseInt(month, 10)),
      month: month.padStart(2, "0"),
      year: parseInt(year, 10),
    }))
    .sort((a, b) => b.year - a.year || parseInt(b.month, 10) - parseInt(a.month, 10));
};
