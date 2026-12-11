import {
  airlineHeading,
  airlineTitle,
  airportHeading,
  airportTitle,
  homeHeading,
  routeHeading,
  routeTitle,
} from "@/i18n/pageText";
import { type Translator } from "@/i18n/translate";
import type { Airport } from "@/types";
import type { Selection } from "@/utils/selectionUrl";

/** What the selection names: the airport's feature, the airline's name, and whether the airline flies from abroad. */
export type SelectionNames = {
  airport?: Airport | null;
  destination?: Airport | null;
  airlineName?: string;
  airlineAbroad?: boolean;
};

type I18n = Pick<Translator, "t" | "tn" | "locale">;

/** The page title, the same as the build writes for /ATL and /airline/DL. */
export const selectionTitle = (
  i18n: I18n,
  { airport, destination, airline }: Selection,
  { airport: feature, destination: to, airlineName, airlineAbroad = false }: SelectionNames = {},
): string => {
  const { t } = i18n;
  if (feature && to) return routeTitle(i18n, feature.properties, to.properties);
  const suffix = "Flight Atlas";
  if (airport && destination)
    return `${t("{from} to {to} direct flights", { from: airport, to: destination })} | ${suffix}`;
  if (airport && airline)
    return `${t("{airport} direct flights on {airline}", { airport, airline: airlineName ?? airline })} | ${suffix}`;
  if (feature) return airportTitle(i18n, feature.properties, feature.geometry.coordinates);
  if (airline) return airlineTitle(i18n, airlineName ?? airline, airlineAbroad);
  return t("Flight Atlas: direct flight route map of the Americas");
};

/** The panel's heading, the same as the build's H1 for /ATL and /airline/DL. */
export const selectionHeading = (
  i18n: I18n,
  { airline }: Selection,
  { airport: feature, destination: to, airlineName, airlineAbroad = false }: SelectionNames = {},
): string => {
  if (feature && to) return routeHeading(i18n, feature.properties, to.properties);
  if (feature) return airportHeading(i18n, feature.properties, feature.geometry.coordinates);
  if (airline) return airlineHeading(i18n, airlineName ?? airline, airline, airlineAbroad);
  return homeHeading(i18n);
};
