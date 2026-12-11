import { describe, expect, it } from "vitest";
import {
  EMPTY_SELECTION,
  buildSelectionPath,
  canonicalPath,
  isAppOnly,
  namedPages,
  parseSelectionPath,
  type Selection,
} from "./selectionUrl";

const sel = (s: Partial<Selection>): Selection => ({ ...EMPTY_SELECTION, ...s });

describe("selection paths", () => {
  it.each([
    ["/", sel({})],
    ["/ATL", sel({ airport: "ATL" })],
    ["/ATL/BOS", sel({ airport: "ATL", destination: "BOS" })],
    ["/airline/DL", sel({ airline: "DL" })],
    ["/ATL/airline/DL", sel({ airport: "ATL", airline: "DL" })],
  ])("round-trips %s", (path, selection) => {
    expect(parseSelectionPath(path)).toEqual(selection);
    expect(buildSelectionPath(selection)).toBe(path);
  });

  it("accepts lowercase codes and a trailing slash", () => {
    expect(parseSelectionPath("/atl/bos/")).toEqual(sel({ airport: "ATL", destination: "BOS" }));
  });

  it.each(["/ATLX", "/A1", "/ATL/BOS/JFK", "/airline/", "/airline/DELTA", "/about"])(
    "reads %s as no selection",
    (path) => {
      expect(parseSelectionPath(path)).toEqual(EMPTY_SELECTION);
    },
  );
});

describe("locale prefixes", () => {
  it("reads the selection after a language prefix", () => {
    expect(parseSelectionPath("/es/ATL")).toEqual(sel({ airport: "ATL" }));
    expect(parseSelectionPath("/fr/ATL/airline/DL")).toEqual(
      sel({ airport: "ATL", airline: "DL" }),
    );
    expect(parseSelectionPath("/pt/airline/UA")).toEqual(sel({ airline: "UA" }));
    expect(parseSelectionPath("/es/")).toEqual(EMPTY_SELECTION);
  });
});

describe("canonicalPath", () => {
  it.each([
    ["/yvr", "/YVR"],
    ["/es/yvr", "/es/YVR"],
    ["/yvr/lax", "/YVR/LAX"],
    ["/pt/yvr/airline/ac", "/pt/YVR/airline/AC"],
    ["/airline/ac", "/airline/AC"],
    ["/atl/bos/", "/ATL/BOS"],
    ["/PBI", "/DJT"],
    ["/fr/pbi/atl", "/fr/DJT/ATL"],
    ["/ATL/PBI", "/ATL/DJT"],
    ["/YVR", "/YVR"],
  ])("spells %s as %s", (path, canonical) => {
    expect(canonicalPath(path)).toBe(canonical);
  });

  it.each(["/", "/about", "/backup/backup.zip", "/.well-known/traffic-advice", "/es/"])(
    "has nothing for %s",
    (path) => {
      expect(canonicalPath(path)).toBeNull();
    },
  );
});

describe("isAppOnly", () => {
  it("is true only for map URLs with no page of their own", () => {
    expect(isAppOnly("/ATL/DFW")).toBe(true);
    expect(isAppOnly("/es/ATL/airline/DL")).toBe(true);
    expect(isAppOnly("/ATL")).toBe(false);
    expect(isAppOnly("/airline/DL")).toBe(false);
    expect(isAppOnly("/backup/backup.zip")).toBe(false);
  });
});

describe("namedPages", () => {
  it("lists the airport and airline pages a map URL names", () => {
    expect(namedPages("/ATL/DFW")).toEqual(["/ATL", "/DFW"]);
    expect(namedPages("/es/ATL/airline/DL")).toEqual(["/ATL", "/airline/DL"]);
    expect(namedPages("/airline/DL")).toEqual(["/airline/DL"]);
    expect(namedPages("/backup/backup.zip")).toEqual([]);
  });
});
