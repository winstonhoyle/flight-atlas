import { describe, expect, it, vi } from "vitest";
import ptCatalog from "../src/i18n/locales/pt.json";
import { translator } from "../src/i18n/translate.js";
import { mapBlock } from "./mapBlock.js";
import { mapSvg } from "./mapSvg.js";

const COORDS = {
  JFK: [-73.78, 40.64],
  LGW: [-0.19, 51.15],
  LHR: [-0.45, 51.47],
  FCO: [12.24, 41.8],
  NRT: [140.39, 35.77],
  SFO: [-122.38, 37.62],
  HNL: [-157.92, 21.32],
  BOS: [-71, 42.36],
  EWR: [-74.17, 40.69],
};
const both = ([airline, src, dst, ...service]) => [
  [airline, src, dst, ...service],
  [airline, dst, src, ...service],
];
const month = (number) => ({ year: 2026, month: number });
const LOST = [...both(["N0", "JFK", "LGW", "s"]), ...both(["N0", "FCO", "JFK"])];
const CURRENT = [
  ["BA", "JFK", "LHR"],
  ["BA", "LHR", "JFK", "s"],
  ["AZ", "FCO", "JFK"],
];
const KNOWN = {
  placeNames: Object.fromEntries(Object.keys(COORDS).map((code) => [code, `${code} & Co`])),
  airlines: { N0: "Norse", BA: "British <Airways>", AZ: "ITA" },
  coords: COORDS,
  months: new Map([
    ["2026-12", CURRENT],
    // Only Rome's page had the route by November.
    [
      "2026-11",
      [
        ["N0", "FCO", "JFK"],
        ["BA", "JFK", "LHR"],
      ],
    ],
    ["2026-10", LOST],
  ]),
  history: [
    {
      from: month(11),
      to: month(12),
      added: both(["AZ", "FCO", "JFK"]),
      lost: LOST,
      unreadable: [],
    },
    { from: month(10), to: month(11), added: both(["BA", "JFK", "LHR"]), lost: [], unreadable: [] },
  ],
};
const BLOCK = { show: "lost", airline: "N0", from: "2026-10", to: "2026-12", caption: "Norse" };
const draw = (changes, known = KNOWN, warn) =>
  mapBlock(
    Object.entries({ ...BLOCK, ...changes })
      .filter(([, value]) => value !== null)
      .map(([name, value]) => `${name}: ${value}`)
      .join("\n"),
    known,
    warn,
  );
const items = (html) => html.match(/<li>.*?<\/li>/g);

describe("mapBlock", () => {
  it("writes its text and links in the article's language", () => {
    const text = Object.entries(BLOCK)
      .map(([name, value]) => `${name}: ${value}`)
      .join("\n");
    const html = mapBlock(text, KNOWN, undefined, translator(ptCatalog, "pt"));
    expect(items(html)[0]).toContain('<a href="/pt/FCO/JFK?month=2026-11">');
    expect(items(html)[0]).toContain(
      'Ainda na lista: <a href="/pt/airline/AZ?month=2026-12">ITA</a>',
    );
    expect(html).toContain('<a href="/pt/about">páginas de aeroportos da Wikipédia</a>');
    expect(html).toContain("Ver as 2 rotas");
  });

  it("draws an airline's lost routes and lists them with who is left", () => {
    const html = draw({});
    expect(items(html)).toEqual([
      '<li><a href="/FCO/JFK?month=2026-11">FCO &amp; Co (FCO) – JFK &amp; Co (JFK)</a>. Still listed: <a href="/airline/AZ?month=2026-12">ITA</a>.</li>',
      '<li><a href="/JFK/LGW?month=2026-10">JFK &amp; Co (JFK) – LGW &amp; Co (LGW)</a>, Seasonal. No airline is listed on it now.</li>',
    ]);
    expect(html).toContain('href="/airline/N0?from=2026-10&amp;to=2026-12&amp;show=lost"');
    expect(html).toContain("October 2026 to December 2026");
    expect(html).toContain("Dashed routes are seasonal or charter.");
    expect(html).toContain("<details><summary>Show the 2 routes</summary><ul>");
    expect(html.match(/<text/g)).toHaveLength(3);
  });

  it("puts an airport first, names its airlines, and links a new route's first month", () => {
    const html = draw({ show: "added", airline: null, airport: "JFK" });
    expect(items(html)).toEqual([
      '<li><a href="/FCO/JFK?month=2026-12">JFK &amp; Co (JFK) – FCO &amp; Co (FCO)</a>: <a href="/airline/AZ?from=2026-10&amp;to=2026-12&amp;show=added">ITA</a></li>',
      '<li><a href="/JFK/LHR?month=2026-11">JFK &amp; Co (JFK) – LHR &amp; Co (LHR)</a>: <a href="/airline/BA?from=2026-10&amp;to=2026-12&amp;show=added">British &lt;Airways&gt;</a></li>',
    ]);
  });

  it("shows a route in one month, seasonal if either page says so", () => {
    const html = draw({ show: "current", airline: null, route: "LHR-JFK", from: null });
    expect(items(html)).toHaveLength(1);
    expect(html).toContain("<summary>Show the route</summary>");
    expect(html).toContain("(LHR) – JFK");
    expect(html).toContain("(Seasonal)");
    expect(html).toContain('href="/LHR/JFK?month=2026-12">Open this map');
  });

  it.each([
    [{ show: "all" }, "added, lost or current"],
    [{ caption: null }, 'needs "caption"'],
    [{ to: null }, 'needs "to"'],
    [{ from: null }, 'earlier "from"'],
    [{ from: "2026-12" }, 'earlier "from"'],
    [{ show: "current" }, 'no "from"'],
    [{ show: "current", from: null, to: "2026-13" }, 'needs "to"'],
    [{ airport: "JFK" }, "one airline, airport or route"],
    [{ airline: null }, "one airline, airport or route"],
    [{ colour: "red" }, "can't have the line"],
    [{ airline: "QQ" }, "unknown code: QQ"],
    [{ airline: "constructor" }, "unknown code"],
    [{ airline: null, airport: "XXX" }, "unknown code: XXX"],
    [{ airline: null, route: "JFK" }, "two codes"],
    [{ from: "2026-09" }, "isn't in the data"],
    [{ airline: "BA" }, "matches no routes"],
  ])("refuses %j", (changes, message) => expect(() => draw(changes)).toThrow(message));

  it("refuses a field that is there twice", () => {
    expect(() => mapBlock("show: lost\nshow: added", KNOWN)).toThrow("twice");
  });

  it("lists a route it can't draw, and says so", () => {
    const warn = vi.fn();
    const coords = { ...COORDS, LGW: undefined };
    const html = draw({}, { ...KNOWN, coords }, warn);
    expect(items(html)).toHaveLength(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no coordinates: LGW"));
    expect(() => draw({}, { ...KNOWN, coords: {} })).toThrow("to draw");
  });
});

describe("mapSvg", () => {
  const svg = (...routes) => mapSvg(routes, COORDS, "A <map>");
  const pathsOf = (text, kind) => new RegExp(`class="${kind}" d="([^"]*)"`).exec(text)?.[1] ?? "";
  const xs = (text) => [...text.matchAll(/<circle cx="([^"]+)"/g)].map((m) => Number(m[1]));

  it("draws seasonal routes apart, and has no colors of its own", () => {
    const text = svg(
      { ends: ["JFK", "LGW"], dashed: true },
      { ends: ["JFK", "FCO"] },
      { ends: ["JFK", "LHR"] },
    );
    expect(pathsOf(text, "route dashed").match(/M/g)).toHaveLength(1);
    expect(pathsOf(text, "route").match(/M/g)).toHaveLength(2);
    expect(text).toContain("<title>A &lt;map&gt;</title><desc>3 routes between 4 airports");
    expect(text).not.toMatch(/#|fill=|stroke=|style=|NaN/);
  });

  it("keeps a route across the antimeridian in one line", () => {
    const text = svg({ ends: ["NRT", "SFO"] }, { ends: ["NRT", "HNL"] });
    expect(pathsOf(text, "route").match(/M/g)).toHaveLength(2);
    const [nrt, sfo, hnl] = xs(text);
    expect(nrt).toBeLessThan(hnl);
    expect(hnl).toBeLessThan(sfo);
  });

  it("cuts the world where no route crosses", () => {
    const text = svg({ ends: ["SFO", "NRT"] }, { ends: ["SFO", "LHR"] });
    const [sfo, nrt, lhr] = xs(text);
    expect(nrt).toBeLessThan(sfo);
    expect(sfo).toBeLessThan(lhr);
  });

  it("labels the busiest airports when there is no room for every code", () => {
    const crowd = Object.fromEntries(
      [..."ABCDEFGH"].map((c, i) => [`AA${c}`, [COORDS.JFK[0] + i * 0.05, COORDS.JFK[1]]]),
    );
    const routes = Object.keys(crowd).map((code) => ({ ends: [code, "LHR"] }));
    const text = mapSvg([...routes, { ends: ["AAH", "FCO"] }], { ...COORDS, ...crowd }, "Map");
    const codes = [...text.matchAll(/>([A-Z]{3})</g)].map((m) => m[1]);
    expect(codes).toEqual(expect.arrayContaining(["LHR", "AAH"]));
    expect(codes.length).toBeLessThan(10);
  });

  it("draws a country border the map shows, and none where there is no other country", () => {
    const at = { ...COORDS, SEA: [-122.31, 47.45], YVR: [-123.18, 49.19], OGG: [-156.43, 20.9] };
    const borders = (...ends) => pathsOf(mapSvg([{ ends }], at, "Map"), "border");
    expect(borders("SEA", "YVR")).toMatch(/^M/);
    expect(borders("HNL", "OGG")).toBe("");
  });

  it("draws one short route, and land only within its frame", () => {
    const text = svg({ ends: ["JFK", "EWR"] });
    const [, height] = /viewBox="0 0 640 (\d+)"/.exec(text);
    const land = [...pathsOf(text, "land").matchAll(/(-?\d+) (-?\d+)/g)];
    expect(land.length).toBeGreaterThan(10);
    for (const [, x, y] of land) {
      expect(Number(x)).toBeGreaterThanOrEqual(-1);
      expect(Number(x)).toBeLessThanOrEqual(641);
      expect(Number(y)).toBeGreaterThanOrEqual(-1);
      expect(Number(y)).toBeLessThanOrEqual(Number(height) + 1);
    }
  });
});
