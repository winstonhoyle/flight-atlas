import { describe, expect, it } from "vitest";
import { airlinesOnPair, rankChanges } from "./rankChanges.js";

const both = ([airline, a, b, ...service]) => [
  [airline, a, b, ...service],
  [airline, b, a, ...service],
];

describe("airlinesOnPair", () => {
  it("finds each airline once, whichever way the pair is written", () => {
    const on = airlinesOnPair([...both(["DL", "ATL", "BOS"]), ["B6", "BOS", "ATL"]]);
    expect(on(["F9", "BOS", "ATL"])).toEqual(["DL", "B6"]);
    expect(on(["F9", "ATL", "MSP"])).toEqual([]);
  });
});

describe("rankChanges", () => {
  const earlier = [
    ...both(["F9", "ATL", "BOS"]),
    ...both(["F9", "ATL", "MSP", "s"]),
    ...both(["DL", "ATL", "BOS"]),
  ];
  const current = [...both(["DL", "ATL", "BOS"]), ...both(["B6", "BOS", "MSP", "c"])];
  const changes = {
    added: both(["B6", "BOS", "MSP", "c"]),
    lost: [...both(["F9", "ATL", "BOS"]), ...both(["F9", "ATL", "MSP", "s"])],
  };
  const { airlines, airports } = rankChanges(changes, earlier, current);
  const of = (list, code) => list.find((s) => s.code === code);

  it("counts pairs once, seasonal and charter apart from year-round", () => {
    expect(of(airlines, "F9")).toMatchObject({
      before: 2,
      added: { total: 0 },
      lost: { total: 2, yearRound: 1, seasonal: 1 },
    });
    expect(of(airlines, "B6")).toMatchObject({ before: 0, added: { total: 1, seasonal: 1 } });
    expect(of(airports, "ATL")).toMatchObject({ before: 3, lost: { total: 2 } });
    expect(of(airports, "MSP")).toMatchObject({ added: { total: 1 }, lost: { total: 1 } });
  });

  it("says who is still listed on each lost pair", () => {
    expect(of(airlines, "F9").lost.routes.map((r) => r.others)).toEqual([["DL"], []]);
  });

  it("includes an airline that didn't change", () => {
    expect(of(airlines, "DL")).toMatchObject({
      before: 1,
      added: { total: 0 },
      lost: { total: 0 },
    });
  });
});
