import { describe, expect, it } from "vitest";
import type { Airport, Problem, RouteRow } from "@/types";
import {
  changedAirports,
  changeProblems,
  rawChanges,
  routeChanges,
  shownChanges,
} from "./routeChanges";

const airport = (IATA: string, destinations = 50): Airport => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [0, 0] },
  properties: { FAA: null, IATA, Name: IATA, url: "", destinations },
});

const problem = (airport: string | null): Problem => ({
  kind: "destinations_table",
  airport,
  airport_name: airport,
  airline: null,
  url: null,
  message: "",
  coordinates: null,
});

describe("routeChanges", () => {
  const from: RouteRow[] = [
    ["DL", "ATL", "BOS"],
    ["AA", "ATL", "JFK"],
    ["UA", "DEN", "ORD"],
  ];
  const to: RouteRow[] = [
    ["DL", "ATL", "BOS"],
    ["B6", "ATL", "JFK"],
    ["WN", "DEN", "AUS"],
    ["WN", "DEN", "AUS"],
  ];

  it("finds added and lost routes, once each", () => {
    expect(routeChanges(from, to)).toEqual({
      added: [
        ["B6", "ATL", "JFK"],
        ["WN", "DEN", "AUS"],
      ],
      lost: [
        ["AA", "ATL", "JFK"],
        ["UA", "DEN", "ORD"],
      ],
    });
  });

  it("ignores a direction only one month lists, but not a new airline on the pair", () => {
    const oneWay: RouteRow[] = [["DL", "GSO", "ATL"]];
    const bothWays: RouteRow[] = [...oneWay, ["DL", "ATL", "GSO"]];
    expect(routeChanges(oneWay, bothWays)).toEqual({ added: [], lost: [] });
    expect(routeChanges(bothWays, oneWay)).toEqual({ added: [], lost: [] });

    const united: RouteRow[] = [
      ["UA", "GSO", "ATL"],
      ["UA", "ATL", "GSO"],
    ];
    expect(routeChanges(bothWays, [...bothWays, ...united])).toEqual({ added: united, lost: [] });
  });

  it("has no changes between identical months", () => {
    expect(routeChanges(from, from)).toEqual({ added: [], lost: [] });
  });
});

describe("changedAirports", () => {
  it("counts changed partners and falls back to the earlier month's airports", () => {
    const rows: RouteRow[] = [
      ["DL", "ATL", "BOS"],
      ["DL", "BOS", "ATL"],
      ["B6", "ATL", "OLD"],
      ["B6", "ATL", "XXX"],
    ];
    const result = changedAirports(rows, [airport("ATL"), airport("BOS")], [airport("OLD")]);
    expect(result.map((a) => [a.properties.IATA, a.properties.destinations])).toEqual([
      ["ATL", 3],
      ["BOS", 1],
      ["OLD", 1],
    ]);
  });
});

describe("changeProblems", () => {
  it("keeps problems at either end of a changed route", () => {
    const problems = [problem("ATL"), problem("BOS"), problem("ORD"), problem(null)];
    expect(changeProblems([["DL", "ATL", "BOS"]], problems)).toEqual(problems.slice(0, 2));
  });
});

describe("rawChanges", () => {
  it("keeps routes gone from an unread page apart from the lost ones", () => {
    const rows: RouteRow[] = [
      ["DL", "ATL", "BOS"],
      ["DL", "ATL", "JFK"],
    ];
    const problem: Problem = {
      kind: "destinations_table",
      airport: "BOS",
      airport_name: null,
      airline: null,
      url: null,
      message: "",
      coordinates: null,
    };
    const all = { routes: rows, problems: [] };
    const unread = { routes: [], problems: [problem] };
    expect(rawChanges(all, unread)).toEqual({
      added: [],
      lost: [rows[1]],
      unreadable: { added: [], lost: [rows[0]] },
    });
    expect(rawChanges(unread, all)).toEqual({
      added: [rows[1]],
      lost: [],
      unreadable: { added: [rows[0]], lost: [] },
    });
    const changes = rawChanges(all, unread);
    const from = { label: "", month: "11", year: 2026 };
    expect(shownChanges(changes, { from, show: "lost" })).toEqual([rows[1]]);
    expect(shownChanges(changes, { from, show: "lost", unreadable: true })).toHaveLength(2);
  });
});
