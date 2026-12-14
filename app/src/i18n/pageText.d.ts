import type { Translator } from "./translate";

type Coordinates = number[];
type AirportFields = { IATA: string; Name: string; City?: string | null; destinations: number };
type I18n = Pick<Translator, "t" | "tn" | "locale">;

export const branded: (text: string) => string;
export const inAmericas: (coordinates: Coordinates) => boolean;
export const fliesFromAbroad: (
  rows: [string, string, string, ...unknown[]][],
  coords: Record<string, Coordinates>,
) => boolean;
export const monthLabel: (tag: string, year: number, month: number) => string;
export const cityAndName: (p: { City: string; Name: string }) => string;
export const airportName: (i18n: I18n, p: AirportFields) => string;
export const airportTitle: (i18n: I18n, p: AirportFields, coordinates: Coordinates) => string;
export const airlineTitle: (i18n: I18n, airline: string, abroad: boolean) => string;
export const airportHeading: (i18n: I18n, p: AirportFields, coordinates: Coordinates) => string;
export const airlineHeading: (i18n: I18n, airline: string, code: string, abroad: boolean) => string;
export const routeTitle: (i18n: I18n, from: AirportFields, to: AirportFields) => string;
export const routeHeading: (i18n: I18n, from: AirportFields, to: AirportFields) => string;
export const homeHeading: (i18n: I18n) => string;
