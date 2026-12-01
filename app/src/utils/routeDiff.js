// Plain JS, so scripts/ can use it at build time; the types are in routeDiff.d.ts.

const key = ([airline, src, dst]) => `${airline}|${src}|${dst}`;

/** The same for both directions of an airline's route. */
export const pairKey = ([airline, src, dst]) => [airline, ...[src, dst].sort()].join("|");

/** One row per airline and pair of airports: a route listed from both ends counts once. */
export const uniqueRoutes = (rows) =>
  [...new Map(rows.toReversed().map((row) => [pairKey(row), row])).values()].reverse();

const missingFrom = (rows, other) => {
  const seen = new Set(other.map(pairKey));
  return [...new Map(rows.map((row) => [key(row), row])).values()].filter(
    (row) => !seen.has(pairKey(row)),
  );
};

/**
 * The raw comparison. An airline swap on the same pair counts as one lost and one added route. A
 * pair the airline already had in either direction is neither.
 */
export const routeChanges = (from, to) => ({
  added: missingFrom(to, from),
  lost: missingFrom(from, to),
});

/** Whether a problem means none of the airport page's routes were read. */
export const isUnreadPage = ({ kind }) =>
  kind === "destinations_table" || kind === "airport_page" || kind === "coordinates";

/** Problems at either end of a changed route: a page the scraper couldn't read may explain it. */
export const changeProblems = (rows, problems) => {
  const codes = new Set(rows.flatMap(([, src, dst]) => [src, dst]));
  return problems.filter((p) => p.airport !== null && codes.has(p.airport));
};

const problemKey = (p) => [p.airport, p.kind, p.airline, p.url].join("|");

/** The later month's problems that the earlier one didn't have. A one-sided route is a report, not a problem. */
export const newProblems = (from, to) => {
  const before = new Set(from.map(problemKey));
  return to.filter((p) => p.kind !== "one_sided_route" && !before.has(problemKey(p)));
};

/** Problems that skip some of a page's routes, as one string per page and cause. */
const skippedOn = (problems) =>
  new Map(
    problems
      .filter(({ kind }) => ["airline_code", "airline_link", "destination_page"].includes(kind))
      .map((p) => [problemKey(p), p]),
  );

const rowOf = ({ row, service }) => (service ? [...row, service] : row);

/** Both directions of a pair, with its service. */
const bothWays = ({ row: [airline, src, dst, marker], service = marker }) => [
  rowOf({ row: [airline, src, dst], service }),
  rowOf({ row: [airline, dst, src], service }),
];

/**
 * Each month's confirmed changes, oldest first. `snapshots` are `{ year, month, rows, problems }`,
 * oldest first. A pair is gained or lost once every airport page that can be read agrees; until
 * then it is waiting. A pair that was listed and now can't be read, or is listed and
 * couldn't be read before, is unreadable, neither lost nor gained. An airport that has never listed a route has no page, so the other end's decides.
 */
export const monthlyChanges = (snapshots) => {
  const pairs = new Map();
  const unreadBefore = [];
  const hasPage = new Set();
  return snapshots.flatMap(({ year, month, rows, problems }, i) => {
    const listed = new Set(rows.map(key));
    const unread = new Set(problems.filter(isUnreadPage).map((p) => p.airport));
    const skipped = skippedOn(problems);
    const airlinesAt = new Set(rows.map(([airline, src]) => `${airline}|${src}`));
    const sources = new Set(rows.map((row) => row[1]));
    // The airport whose new problem may hide the pair now: the whole airline is gone from its page,
    // or the destination from the data.
    const skippedAt = ({ row: [airline, a, b], skipped: before }) =>
      [...skipped].find(
        ([id, { kind, airport }]) =>
          (airport === a || airport === b) &&
          !before?.has(id) &&
          (kind === "destination_page"
            ? !sources.has(airport === a ? b : a)
            : !airlinesAt.has(`${airline}|${airport}`)),
      )?.[1].airport;
    const services = new Map();
    for (const row of rows) {
      hasPage.add(row[1]);
      const k = pairKey(row);
      services.set(k, services.get(k) ?? row[3]);
      if (!pairs.has(k)) {
        const [airline, ...ends] = row.slice(0, 3);
        // Absent so far means unlisted if some earlier month had both ends' pages read.
        const known = unreadBefore.some((codes) => !ends.some((end) => codes.has(end)));
        pairs.set(k, {
          row: [airline, ...ends],
          listed: known ? false : null,
          hiddenAt: known ? undefined : ends.find((end) => unreadBefore.at(-1)?.has(end)),
        });
      }
    }
    const added = [];
    const lost = [];
    const waiting = [];
    const unreadable = [];
    for (const [k, pair] of pairs) {
      const [airline, ...ends] = pair.row;
      if (services.has(k)) pair.service = services.get(k);
      const unreadEnd = ends.find((end) => unread.has(end));
      if (unreadEnd) {
        if (pair.listed && !services.has(k))
          unreadable.push({ row: rowOf(pair), airport: unreadEnd, change: "lost" });
        continue;
      }
      const voters = ends.filter((end) => hasPage.has(end));
      const listing = voters.filter((end) =>
        listed.has(key([airline, end, ends.find((other) => other !== end)])),
      );
      if (!voters.length) continue;
      if (listing.length && listing.length < voters.length) {
        pair.since ??= { year, month };
        if (pair.listed !== null)
          waiting.push({
            row: rowOf(pair),
            listedBy: listing[0],
            was: pair.listed ? "listed" : "unlisted",
            since: pair.since,
          });
        continue;
      }
      const now = listing.length > 0;
      if (now) pair.skipped = skipped;
      else if (pair.listed) {
        const airport = skippedAt(pair);
        if (airport) {
          unreadable.push({ row: rowOf(pair), airport, change: "lost" });
          continue;
        }
      }
      if (pair.listed !== null && pair.listed !== now) (now ? added : lost).push(...bothWays(pair));
      if (pair.hiddenAt && now)
        unreadable.push({ row: rowOf(pair), airport: pair.hiddenAt, change: "added" });
      pair.hiddenAt = undefined;
      pair.listed = now;
      pair.since = undefined;
    }
    unreadBefore.push(unread);
    const before = snapshots[i - 1];
    if (!before) return [];
    return [
      {
        from: { year: before.year, month: before.month },
        to: { year, month },
        added,
        lost,
        waiting,
        unreadable,
      },
    ];
  });
};

/**
 * Consecutive months' changes, oldest first, as one: a route gained then lost is neither.
 * Unreadable losses are
 * the last month's.
 */
export const combineChanges = (months) => {
  const net = new Map();
  for (const { added, lost } of months) {
    for (const [change, rows] of [
      ["added", added],
      ["lost", lost],
    ]) {
      for (const row of rows) {
        const k = key(row);
        if (net.has(k) && net.get(k).change !== change) net.delete(k);
        else net.set(k, { change, row });
      }
    }
  }
  const rowsOf = (change) => [...net.values()].filter((n) => n.change === change).map((n) => n.row);
  const unreadable = (change, among) =>
    uniqueRoutes(
      among.flatMap((m) => m.unreadable.filter((u) => u.change === change).map((u) => u.row)),
    )
      .filter((row) => !net.has(key(row)))
      .flatMap((row) => bothWays({ row }));
  return {
    added: rowsOf("added"),
    lost: rowsOf("lost"),
    unreadable: { added: unreadable("added", months), lost: unreadable("lost", months.slice(-1)) },
  };
};
