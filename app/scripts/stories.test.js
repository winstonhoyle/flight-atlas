import { afterEach, describe, expect, it, vi } from "vitest";
import { siteData } from "./data.js";
import {
  chosen,
  lastEditsOf,
  leadSubject,
  leadsOf,
  mentions,
  printed,
  storyData,
  tables,
} from "./stories.js";

const both = ([airline, a, b, ...service]) => [
  [airline, a, b, ...service],
  [airline, b, a, ...service],
];
const month = (n, rows, problems = []) => ({
  year: 2026,
  month: n,
  listed: ["ATL", "BOS", "MSP"].map((IATA) => ({
    properties: { IATA, Name: `${IATA} Airport`, url: `https://en.wikipedia.org/wiki/${IATA}_Air` },
    geometry: { coordinates: [0, 0] },
  })),
  linked: { F9: "Frontier Airlines", DL: "Delta Air Lines" },
  rows,
  problems,
});

const DL = both(["DL", "ATL", "MSP"]);
const OCT = month(10, [...DL, ...both(["F9", "ATL", "BOS"]), ...both(["F9", "MSP", "BOS"])]);
const NOV = month(11, [...DL, ...both(["F9", "ATL", "BOS"]), ["F9", "MSP", "BOS"]]);
const DEC = month(
  12,
  [...DL, ["F9", "MSP", "BOS"]],
  [
    { kind: "destination_page", airport: "BOS", airline: "X", url: null },
    { kind: "one_sided_route", airport: "ATL", airline: "X", url: null },
  ],
);
const snapshots = [DEC, NOV, OCT];
const site = siteData(snapshots);

afterEach(() => vi.unstubAllGlobals());

describe("chosen", () => {
  it("takes the two newest months, or the ones asked for", () => {
    expect(chosen(snapshots)).toEqual({ from: NOV, to: DEC });
    expect(chosen(snapshots, "2026-10", "2026-12")).toEqual({ from: OCT, to: DEC });
    expect(chosen(snapshots, "", "2026-11")).toEqual({ from: OCT, to: NOV });
  });

  it("refuses a month it can't compare", () => {
    expect(() => chosen(snapshots, "2026-12", "2026-11")).toThrow("before TO");
    expect(() => chosen(snapshots, "2026-01")).toThrow("no data for 2026-01");
    expect(() => chosen(snapshots, "x")).toThrow("isn't a month");
    expect(() => chosen([DEC])).toThrow("no month before");
  });
});

describe("storyData", () => {
  it("puts raw counts, new problems and waiting pairs beside the confirmed ones", () => {
    const data = storyData(NOV, DEC, site.history);
    expect(data.airlines.find((a) => a.code === "F9")).toMatchObject({
      lost: { total: 1 },
      rawLost: 1,
      newProblems: 1,
      waiting: 1,
      longestWait: 2,
    });
    expect(data.airports.find((a) => a.code === "ATL")).toMatchObject({ newProblems: 1 });
    expect(data.gone.map((g) => g.pair)).toEqual(["ATL–BOS"]);
  });

  it("combines months that aren't neighbors", () => {
    const data = storyData(OCT, DEC, site.history);
    expect(data.airlines.find((a) => a.code === "F9")).toMatchObject({
      lost: { total: 1 },
      before: 2,
    });
  });
});

describe("printed", () => {
  it("prints every airline and the waiting pairs with their pages' last edits", () => {
    const shown = tables(storyData(NOV, DEC, site.history), NOV, DEC, site, { MSP: "2026-11-30" });
    const text = shown.map((table) => printed(table)).join("\n");
    expect(text).toContain("Airlines (2)");
    expect(text).toMatch(/MSP–BOS .*listed +MSP +2 +MSP 2026-11-30/);
  });

  it("writes CSV that a spreadsheet won't run as a formula", () => {
    const table = {
      title: "T",
      columns: ["A", "B"],
      rows: [
        ["=1+1", -2],
        ['a "b", c', "x\u001b[0m"],
      ],
    };
    expect(printed(table, true)).toBe(`T\nA,B\n'=1+1,-2\n"a ""b"", c",x [0m`);
  });
});

describe("Wikipedia leads", () => {
  it("matches names in any case and codes only as written", () => {
    expect(mentions("frontier ends BOS", ["Frontier"], ["F9"])).toBe(true);
    expect(mentions("f9 and F90", ["Frontier"], ["F9"])).toBe(false);
    expect(mentions("Añadida Frontieraé", ["Frontier"], [])).toBe(false);
  });

  it("asks only for the pages the code's routes touch, and refuses an unknown code", () => {
    const data = storyData(NOV, DEC, site.history);
    const features = Object.fromEntries(DEC.listed.map(({ properties: p }) => [p.IATA, p]));
    const subject = leadSubject("F9", data, site, features);
    expect(subject.pages.map((p) => p.code)).toEqual(["ATL", "BOS", "MSP"]);
    expect(subject.words).toContain("Frontier");
    expect(leadSubject("DL", data, site, features).pages).toEqual([]);
    expect(() => leadSubject("toString", data, site, features)).toThrow("neither");
  });

  it("follows continuations, sends the User-Agent, and keeps the edits that mention it", async () => {
    const answer = (revisions, next) =>
      Response.json({ query: { pages: [{ revisions }] }, ...(next && { continue: next }) });
    const edit = (revid, comment) => ({ revid, comment, timestamp: "2026-11-20T10:00:00Z" });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          answer([edit(1, "Frontier ended"), edit(2, "typo")], { rvcontinue: "x" }),
        )
        .mockResolvedValueOnce(answer([edit(3, "F9 to MSP"), { revid: 4 }])),
    );
    const pages = [{ code: "ATL", url: "https://en.wikipedia.org/wiki/S%C3%A3o_Paulo" }];
    const leads = await leadsOf("F9", { pages, words: ["Frontier"] }, "a", "b");
    expect(leads.map((l) => l[3])).toEqual([
      "https://en.wikipedia.org/w/index.php?diff=1",
      "https://en.wikipedia.org/w/index.php?diff=3",
    ]);
    const [url, options] = fetch.mock.calls[1];
    expect(new URL(url).searchParams.get("titles")).toBe("São Paulo");
    expect(new URL(url).searchParams.get("rvcontinue")).toBe("x");
    expect(options.headers["User-Agent"]).toContain("FlightAtlasBot");
  });

  it("finds a moved page's last edit, and reports an API error", async () => {
    const query = {
      redirects: [{ from: "Old name", to: "New name" }],
      pages: [{ title: "New name", revisions: [{ timestamp: "2026-11-20T10:00:00Z" }] }],
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ query })));
    const pages = [{ code: "ATL", url: "https://en.wikipedia.org/wiki/Old_name" }];
    expect(await lastEditsOf(pages)).toEqual({ ATL: "2026-11-20" });
    vi.stubGlobal("fetch", async () => Response.json({ error: { info: "bad" } }));
    await expect(lastEditsOf(pages)).rejects.toThrow("Wikipedia: bad");
  });
});
