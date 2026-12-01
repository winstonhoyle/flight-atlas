import { groupBy } from "../src/utils/groupBy.js";
import { pairKey, uniqueRoutes } from "../src/utils/routeDiff.js";

const samePair = ([, src, dst]) => pairKey(["", src, dst]);

/** Looks up the airlines these rows list on a row's pair of airports, in either direction. */
export const airlinesOnPair = (rows) => {
  const byPair = groupBy(rows, samePair);
  return (row) => [...new Set((byPair.get(samePair(row)) ?? []).map((r) => r[0]))];
};

const byAirline = (row) => [row[0]];
const byAirport = (row) => [row[1], row[2]];

/** Each subject's rows: an airline's, or an airport's at either end. */
const bySubject = (rows, subjects) => {
  const tagged = rows.flatMap((row) => subjects(row).map((code) => ({ code, row })));
  return new Map(
    [...groupBy(tagged, (t) => t.code)].map(([code, all]) => [code, all.map((t) => t.row)]),
  );
};

const counted = (routes = []) => {
  const seasonal = routes.filter(({ row }) => row[3]).length;
  return { total: routes.length, yearRound: routes.length - seasonal, seasonal, routes };
};

/**
 * Every airline and airport by code, with its pairs `added` and `lost` (`seasonal` counts charter
 * too) and the pairs it had `before`. `earlier` and `current` are the two months' rows. Each lost
 * route has `others`, the airlines still listed on it.
 */
export const rankChanges = ({ added, lost }, earlier, current) => {
  const before = uniqueRoutes(earlier);
  const still = airlinesOnPair(current);
  const routes = {
    added: uniqueRoutes(added).map((row) => ({ row })),
    lost: uniqueRoutes(lost).map((row) => ({
      row,
      others: still(row).filter((airline) => airline !== row[0]),
    })),
  };
  const rank = (subjects) => {
    const had = bySubject(before, subjects);
    const ofRoute = ({ row }) => subjects(row);
    const gains = bySubject(routes.added, ofRoute);
    const losses = bySubject(routes.lost, ofRoute);
    const codes = new Set([...had.keys(), ...gains.keys(), ...losses.keys()]);
    for (const row of current) subjects(row).forEach((code) => codes.add(code));
    return [...codes].sort().map((code) => ({
      code,
      added: counted(gains.get(code)),
      lost: counted(losses.get(code)),
      before: had.get(code)?.length ?? 0,
    }));
  };
  return { airlines: rank(byAirline), airports: rank(byAirport) };
};
