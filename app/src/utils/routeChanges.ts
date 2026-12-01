import type { Translator } from "@/i18n/translate";
import type { Airport, Compare, Problem, RouteChange, RouteRow } from "@/types";

import { changeProblems, isUnreadPage, routeChanges, type Changes } from "./routeDiff";

export type { Changes } from "./routeDiff";
export { changeProblems, combineChanges, routeChanges, uniqueRoutes } from "./routeDiff";

/**
 * Airports on a changed route, busiest first. `destinations` becomes the number of airports
 * it gained or lost a route to. Later months' airports win; earlier ones fill in airports a
 * lost route's end no longer appears in.
 */
export const changedAirports = (rows: RouteRow[], later: Airport[], earlier: Airport[]) => {
  const partners = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (!partners.has(a)) partners.set(a, new Set());
    partners.get(a)!.add(b);
  };
  for (const [, src, dst] of rows) {
    link(src, dst);
    link(dst, src);
  }
  const byCode = new Map([...earlier, ...later].map((a) => [a.properties.IATA, a]));
  return [...partners]
    .flatMap(([code, others]): Airport[] => {
      const airport = byCode.get(code);
      return airport
        ? [{ ...airport, properties: { ...airport.properties, destinations: others.size } }]
        : [];
    })
    .sort((a, b) => b.properties.destinations - a.properties.destinations);
};

/**
 * The raw comparison, for when the build's confirmed one is missing. A route one month has and an
 * unread page may hide in the other is unreadable.
 */
export const rawChanges = (
  from: { routes: RouteRow[]; problems: Problem[] },
  to: { routes: RouteRow[]; problems: Problem[] },
): Changes => {
  const { added, lost } = routeChanges(from.routes, to.routes);
  const split = (rows: RouteRow[], problems: Problem[]) => {
    const unread = problems.filter(isUnreadPage);
    const isUnreadable = (row: RouteRow) => changeProblems([row], unread).length > 0;
    return [rows.filter((row) => !isUnreadable(row)), rows.filter(isUnreadable)];
  };
  const [gained, gainedUnread] = split(added, from.problems);
  const [dropped, droppedUnread] = split(lost, to.problems);
  return { added: gained, lost: dropped, unreadable: { added: gainedUnread, lost: droppedUnread } };
};

/** The rows a comparison shows. */
export const shownChanges = (changes: Changes, { show, unreadable }: Compare) =>
  unreadable ? [...changes[show], ...changes.unreadable[show]] : changes[show];

/** The wording of each kind of change; `count` and `atAirport` take the number of routes and destinations. */
export const changeTexts = (
  { t, tn }: Pick<Translator, "t" | "tn">,
  range = "",
): Record<
  RouteChange,
  {
    label: string;
    heading: string;
    none: string;
    sign: string;
    count: (n: number) => string;
    atAirport: (n: number, airport: string) => string;
  }
> => ({
  added: {
    label: t("New routes"),
    heading: t("New routes, {range}", { range }),
    none: t("No new routes, {range}.", { range }),
    sign: "+",
    count: (n) => tn("{n} new route", "{n} new routes", n),
    atAirport: (n, airport) =>
      tn(
        "{airport} has new routes to {n} destination.",
        "{airport} has new routes to {n} destinations.",
        n,
        { airport },
      ),
  },
  lost: {
    label: t("Lost routes"),
    heading: t("Lost routes, {range}", { range }),
    none: t("No lost routes, {range}.", { range }),
    sign: "−",
    count: (n) => tn("{n} lost route", "{n} lost routes", n),
    atAirport: (n, airport) =>
      tn(
        "{airport} has lost routes to {n} destination.",
        "{airport} has lost routes to {n} destinations.",
        n,
        { airport },
      ),
  },
});
