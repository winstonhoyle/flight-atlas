// What a map URL selects, and its one canonical spelling. The app and the Pages middleware
// (functions/_middleware.js) both read URLs with it, so its imports stay relative and alias-free.
import { localeOf, stripLocale, withLocale } from "../i18n/translate.js";

export type Selection = {
  airport: string;
  destination: string;
  airline: string;
};

export const EMPTY_SELECTION: Selection = { airport: "", destination: "", airline: "" };

/** Airports whose IATA code changed on Wikipedia: links to the old code go to the new one. */
export const RENAMED_AIRPORTS: Record<string, string> = { PBI: "DJT" };

const AIRPORT = /^[A-Z]{3}$/;
const AIRLINE = /^[A-Z0-9]{2,3}$/;

export const parseSelectionPath = (pathname: string): Selection => {
  const parts = stripLocale(pathname)
    .split("/")
    .filter(Boolean)
    .map((p) => p.toUpperCase());

  if (parts.length === 2 && parts[0] === "AIRLINE" && AIRLINE.test(parts[1])) {
    return { ...EMPTY_SELECTION, airline: parts[1] };
  }
  if (parts.length === 1 && AIRPORT.test(parts[0])) {
    return { ...EMPTY_SELECTION, airport: parts[0] };
  }
  if (parts.length === 2 && AIRPORT.test(parts[0]) && AIRPORT.test(parts[1])) {
    return { ...EMPTY_SELECTION, airport: parts[0], destination: parts[1] };
  }
  if (
    parts.length === 3 &&
    AIRPORT.test(parts[0]) &&
    parts[1] === "AIRLINE" &&
    AIRLINE.test(parts[2])
  ) {
    return { ...EMPTY_SELECTION, airport: parts[0], airline: parts[2] };
  }
  return EMPTY_SELECTION;
};

export const buildSelectionPath = ({ airport, destination, airline }: Selection): string => {
  if (airport && destination) return `/${airport}/${destination}`;
  if (airport && airline) return `/${airport}/airline/${airline}`;
  if (airport) return `/${airport}`;
  if (airline) return `/airline/${airline}`;
  return "/";
};

const renamed = (code: string) => RENAMED_AIRPORTS[code] ?? code;

/**
 * How the site spells a map URL, in its language: `/es/yvr` is `/es/YVR`, `/PBI` is `/DJT`.
 * Null when the path selects nothing.
 */
export const canonicalPath = (pathname: string): string | null => {
  const selection = parseSelectionPath(pathname);
  if (!selection.airport && !selection.airline) return null;
  const path = buildSelectionPath({
    ...selection,
    airport: renamed(selection.airport),
    destination: renamed(selection.destination),
  });
  return withLocale(path, localeOf(pathname));
};

/** Whether a map URL has no page of its own, so the app answers it: `/ATL/DFW`, `/ATL/airline/DL`. */
export const isAppOnly = (pathname: string): boolean => {
  const { airport, destination, airline } = parseSelectionPath(pathname);
  return Boolean(airport && (destination || airline));
};

/** The built pages a map URL names, which must all exist for the URL to work: `/ATL/DFW` names `/ATL` and `/DFW`. */
export const namedPages = (pathname: string): string[] => {
  const { airport, destination, airline } = parseSelectionPath(pathname);
  return [
    airport && `/${airport}`,
    destination && `/${destination}`,
    airline && `/airline/${airline}`,
  ].filter((page): page is string => Boolean(page));
};
