import { describe, expect, it } from "vitest";
import { translator } from "@/i18n/translate";
import { selectionHeading, selectionTitle } from "./selectionPath";
import { EMPTY_SELECTION, type Selection } from "./selectionUrl";

const english = translator({});
const sel = (s: Partial<Selection>): Selection => ({ ...EMPTY_SELECTION, ...s });

describe("selectionTitle", () => {
  const atl = {
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [-84.4, 33.6] },
    properties: {
      FAA: "ATL",
      IATA: "ATL",
      Name: "Hartsfield–Jackson Atlanta International Airport",
      City: "Atlanta",
      url: "",
      destinations: 248,
    },
  };

  it("names the route, airport, or airline", () => {
    expect(selectionTitle(english, sel({ airport: "ATL", destination: "BOS" }))).toBe(
      "ATL to BOS direct flights | Flight Atlas",
    );
    expect(selectionTitle(english, sel({ airport: "ATL" }), { airport: atl })).toBe(
      "Atlanta Airport (ATL): 248 Nonstop Destinations & Airlines",
    );
    expect(
      selectionTitle(english, sel({ airline: "DL" }), { airlineName: "Delta Air Lines" }),
    ).toBe("Delta Air Lines Routes & Destinations Map | Flight Atlas");
    expect(
      selectionTitle(english, sel({ airline: "BA" }), {
        airlineName: "British Airways",
        airlineAbroad: true,
      }),
    ).toBe("British Airways Routes to the Americas | Flight Atlas");
  });

  it("names a route by its cities when both airports are known", () => {
    const bos = { ...atl, properties: { ...atl.properties, IATA: "BOS", City: "Boston" } };
    expect(
      selectionTitle(english, sel({ airport: "ATL", destination: "BOS" }), {
        airport: atl,
        destination: bos,
      }),
    ).toBe("Atlanta (ATL) to Boston (BOS): Nonstop Flights & Airlines");
  });

  it("uses the language's catalog", () => {
    const es = translator({
      "{from} to {to} direct flights": "Vuelos directos de {from} a {to}",
    });
    expect(selectionTitle(es, sel({ airport: "ATL", destination: "BOS" }))).toBe(
      "Vuelos directos de ATL a BOS | Flight Atlas",
    );
  });
});

describe("selectionHeading", () => {
  it("matches the static page's H1, and names the map with nothing chosen", () => {
    expect(selectionHeading(english, sel({}))).toBe("Direct flight route map of the Americas");
    expect(
      selectionHeading(english, sel({ airline: "DL" }), { airlineName: "Delta Air Lines" }),
    ).toBe("Delta Air Lines (DL) routes");
  });
});
