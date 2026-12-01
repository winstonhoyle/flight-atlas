import type { Translate } from "@/i18n/translate";
import type { Problem, ProblemKind } from "@/types";

export const problemLabels = (t: Translate): Record<ProblemKind, string> => ({
  destinations_table: t("Page doesn't follow the usual format"),
  destination_page: t("Unreadable destination page"),
  airline_code: t("Airline page has no IATA code"),
  airline_link: t("Airline isn't linked"),
  airport_page: t("Broken link in the airport list"),
  coordinates: t("No coordinates"),
  one_sided_route: t("Route listed by only one airport"),
});

export const problemLabel = (t: Translate, problem: Problem) =>
  problemLabels(t)[problem.kind] ?? problem.kind;

export const airlineAnchor = (name: string) => `airline-${name.replace(/[^A-Za-z0-9]+/g, "-")}`;

export { errorsUrl } from "./monthLinks";
export { groupBy } from "./groupBy";
