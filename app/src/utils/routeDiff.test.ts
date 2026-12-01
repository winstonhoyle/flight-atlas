import { describe, expect, it } from "vitest";
import type { ProblemKind, RouteRow } from "@/types";
import { combineChanges, monthlyChanges, uniqueRoutes } from "./routeDiff";

// ATL and BOS list each other throughout, so both have a page whatever DL's route does.
const PAGES: RouteRow[] = [
  ["AA", "ATL", "BOS"],
  ["AA", "BOS", "ATL"],
];
const ATL: RouteRow = ["DL", "ATL", "BOS"];
const BOS: RouteRow = ["DL", "BOS", "ATL"];
const BOTH = [ATL, BOS];

type Problems = { kind: ProblemKind; airport: string; airline?: string; url?: string }[];

const run = (months: RouteRow[][], problems: Problems[] = []) =>
  monthlyChanges(
    months.map((rows, i) => ({
      year: 2026,
      month: i + 1,
      rows: [...PAGES, ...rows],
      problems: problems[i] ?? [],
    })),
  );

const outcome = (months: RouteRow[][], problems?: Problems[]) =>
  run(months, problems).map(({ added, lost, waiting, unreadable }) =>
    [
      added.length && "gained",
      lost.length && "lost",
      waiting.length && "waiting",
      unreadable.length && "unreadable",
    ]
      .filter(Boolean)
      .join(),
  );

describe("monthlyChanges", () => {
  it.each<[string, RouteRow[][], string[]]>([
    ["both pages add it", [[], BOTH], ["gained"]],
    ["both pages drop it", [BOTH, []], ["lost"]],
    ["staggered drop", [BOTH, [ATL], []], ["waiting", "lost"]],
    ["staggered add", [[], [ATL], BOTH], ["waiting", "gained"]],
    ["one page adds it and keeps it (Varadero)", [[], [ATL], [ATL]], ["waiting", "waiting"]],
    ["one page adds it and reverts", [[], [ATL], []], ["waiting", ""]],
    ["a page flickers", [BOTH, [ATL], BOTH], ["waiting", ""]],
    ["seasonal, gone and back", [BOTH, [], BOTH], ["lost", "gained"]],
    ["one page in the first month, then both", [[ATL], BOTH, []], ["", "lost"]],
    ["one page in the first month, then neither", [[ATL], [], BOTH], ["", "gained"]],
  ])("%s", (_, months, expected) => expect(outcome(months)).toEqual(expected));

  it("leaves a route as it was while a page can't be read", () => {
    const unread: Problems = [{ kind: "destinations_table", airport: "BOS" }];
    expect(outcome([BOTH, [], []], [[], unread, []])).toEqual(["unreadable", "lost"]);
    expect(outcome([BOTH, [], BOTH], [[], unread, []])).toEqual(["unreadable", ""]);
    expect(outcome([BOTH, [ATL]], [[], unread])).toEqual([""]);
    expect(outcome([[], BOTH], [unread, []])).toEqual(["unreadable"]);
    expect(outcome([BOTH, []], [[], [{ ...unread[0], kind: "one_sided_route" }]])).toEqual([
      "lost",
    ]);
  });

  it("doesn't report a route first seen after its page was unread for a while", () => {
    const unread: Problems = [{ kind: "destinations_table", airport: "BOS" }];
    expect(outcome([[], [], BOTH], [[], unread, []])).toEqual(["", "gained"]);
    expect(outcome([[], [], BOTH], [unread, unread, []])).toEqual(["", "unreadable"]);
  });

  it.each<[ProblemKind, RouteRow[]]>([
    ["airline_code", BOTH],
    ["airline_link", BOTH],
    [
      "destination_page",
      [
        ["DL", "ATL", "PVE"],
        ["DL", "PVE", "ATL"],
      ],
    ],
  ])("never calls a route lost while a new %s problem may hide it", (kind, rows) => {
    const problem: Problems = [{ kind, airport: "ATL" }];
    expect(outcome([rows, [], []], [[], problem, []])).toEqual(["unreadable", "lost"]);
    expect(outcome([rows, [], rows], [[], problem, []])).toEqual(["unreadable", ""]);
    expect(run([rows, []], [[], problem])[0].unreadable).toEqual([
      { row: rows[0], airport: "ATL", change: "lost" },
    ]);
    expect(outcome([rows, []], [problem, problem])).toEqual(["lost"]);
    expect(outcome([rows, []], [[], [{ ...problem[0], airport: "JFK" }]])).toEqual(["lost"]);
  });

  it("still calls a route lost when the problem can't be about it", () => {
    const problem: Problems = [{ kind: "airline_link", airport: "ATL" }];
    const other: RouteRow[] = [
      ["DL", "ATL", "JFK"],
      ["DL", "JFK", "ATL"],
    ];
    expect(outcome([[...BOTH, ...other], other], [[], problem])).toEqual(["lost"]);
  });

  it("lets the other page decide for an airport that has never listed a route", () => {
    const toPVE: RouteRow[] = [["DL", "ATL", "PVE"]];
    expect(outcome([[], toPVE, []])).toEqual(["gained", "lost"]);
  });

  it("counts a second airline on a pair, in both directions and with its service", () => {
    const [{ added }] = run([
      [],
      [
        ["DL", "ATL", "BOS", "s"],
        ["DL", "BOS", "ATL"],
      ],
    ]);
    expect(added).toEqual([
      ["DL", "ATL", "BOS", "s"],
      ["DL", "BOS", "ATL", "s"],
    ]);
    expect(uniqueRoutes(added)).toEqual([["DL", "ATL", "BOS", "s"]]);
  });

  it("says which page lists a waiting route, and since when", () => {
    const [, second] = run([BOTH, [BOS], [BOS]]);
    expect(second.waiting).toEqual([
      {
        row: ["DL", "ATL", "BOS"],
        listedBy: "BOS",
        was: "listed",
        since: { year: 2026, month: 2 },
      },
    ]);
  });

  it("has nothing to say about a single month", () => {
    expect(run([BOTH])).toEqual([]);
  });

  it("doesn't change past months when one is added", () => {
    const months = [BOTH, [ATL], []];
    expect(run([...months, BOTH]).slice(0, 2)).toEqual(run(months));
  });
});

describe("combineChanges", () => {
  const NONE = { added: [], lost: [], unreadable: { added: [], lost: [] } };

  it("keeps a route that was unreadable before, unless it changed later", () => {
    const unread: Problems = [{ kind: "destinations_table", airport: "BOS" }];
    const found = { ...NONE, unreadable: { added: BOTH, lost: [] } };
    expect(combineChanges(run([[], BOTH, BOTH], [unread, [], []]))).toEqual(found);
    expect(combineChanges(run([[], BOTH, []], [unread, [], []])).unreadable).toEqual(
      NONE.unreadable,
    );
  });

  it("has the routes unreadable in the last month, both ways", () => {
    const unread: Problems = [{ kind: "destinations_table", airport: "BOS" }];
    expect(combineChanges(run([BOTH, []], [[], unread]))).toEqual({
      ...NONE,
      unreadable: { added: [], lost: BOTH },
    });
    expect(combineChanges(run([BOTH, [], BOTH], [[], unread, []]))).toEqual(NONE);
  });

  it("cancels a route gained then lost, and keeps the rest", () => {
    expect(combineChanges(run([[], BOTH, []]))).toEqual(NONE);
    expect(combineChanges(run([BOTH, [], BOTH]))).toEqual(NONE);
    expect(combineChanges(run([[], BOTH, BOTH])).added).toEqual(BOTH);
  });
});
