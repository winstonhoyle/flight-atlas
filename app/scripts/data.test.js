import { afterEach, describe, expect, it, vi } from "vitest";
import { departed, loadData, placed, siteData } from "./data.js";

const airport = (IATA) => ({
  properties: { IATA, Name: `${IATA} Airport`, destinations: 1 },
  geometry: { coordinates: [0, 0] },
});

const month = (n, codes, linked, rows = []) => ({
  year: 2026,
  month: n,
  listed: codes.map(airport),
  linked,
  rows,
  problems: [],
});

const OCT = month(10, ["ATL", "TFN", "YYY"], { DL: "Delta", N0: "Norse" });
const NOV = month(11, ["ATL", "TFN"], { DL: "Delta", N0: "Norse Atlantic", ZZ: "Old name" });
const DEC = month(12, ["ATL", "YYY"], { DL: "Delta", ZZ: "New airline" });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("departed", () => {
  it("finds what the newest month lacks, with the last month that had it", () => {
    const { airports, airlines } = departed([DEC, NOV, OCT]);
    expect(airports.map((a) => [a.feature.properties.IATA, a.last.month])).toEqual([["TFN", 11]]);
    expect(airlines.map((a) => [a.code, a.name, a.last.month])).toEqual([
      ["N0", "Norse Atlantic", 11],
    ]);
  });
});

describe("siteData", () => {
  it("names departed airports and airlines, and prefers the newest name", () => {
    const { names, airlines, history } = siteData([DEC, NOV, OCT]);
    expect(names.TFN).toBe("TFN Airport");
    expect(airlines).toMatchObject({ N0: "Norse Atlantic", ZZ: "New airline" });
    expect(history.map((h) => h.to.month)).toEqual([12, 11]);
  });

  it("places an airport that only other pages list, without giving it a page", () => {
    const hilo = { ...airport("ITO"), properties: { IATA: "ITO", Name: "Hilo", destinations: 0 } };
    const { listed, unlisted } = placed([airport("HNL"), hilo]);
    const site = siteData([{ ...DEC, listed, unlisted }]);
    expect(site.listed.map((f) => f.properties.IATA)).toEqual(["HNL"]);
    expect(site.names).not.toHaveProperty("ITO");
    expect(site.placeNames.ITO).toBe("Hilo");
    expect(site.coords.ITO).toEqual([0, 0]);
  });

  it("has no changes with a single month", () => {
    expect(siteData([DEC])).toMatchObject({
      history: [],
      departed: { airports: [], airlines: [] },
    });
  });
});

describe("loadData", () => {
  it("retries a request that may pass, and gives up after three more tries", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const answers = [
      () => new Response("", { status: 503 }),
      () => Promise.reject(new Error("reset")),
    ];
    const bodies = {
      "/available_months": [{ year: "2026", month: "9" }],
      "/airports": {},
      "/airlines": {},
    };
    const body = (url) => Response.json(bodies[new URL(url).pathname] ?? []);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => (answers.shift() ?? (() => body(url)))()),
    );
    const loading = loadData();
    await vi.runAllTimersAsync();
    expect((await loading).lastmod).toBe("2026-09-01");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 503 })),
    );
    const failing = loadData();
    await vi.runAllTimersAsync();
    expect(await failing).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("is null when any request fails, but not for a month without problems", async () => {
    const answer = (status, broken) =>
      vi.fn(async (url) => {
        const { pathname } = new URL(url);
        if (pathname === broken) return new Response("{}", { status });
        const body = {
          "/available_months": [{ year: "2026", month: "9" }],
          "/airports": { features: [airport("ATL")] },
          "/airlines": {},
        }[pathname];
        return new Response(JSON.stringify(body ?? []));
      });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", answer(404, "/problems"));
    expect((await loadData()).lastmod).toBe("2026-09-01");
    expect(fetch.mock.calls.map(([url]) => url.href)).toContainEqual(
      expect.stringContaining("/routes?year=2026&month=09"),
    );
    // Never Cloudflare's copy, which can be older than a re-scrape.
    expect(fetch.mock.calls.every(([url]) => url.searchParams.has("build"))).toBe(true);
    vi.stubGlobal("fetch", answer(400, "/routes"));
    expect(await loadData()).toBeNull();
  });
});
