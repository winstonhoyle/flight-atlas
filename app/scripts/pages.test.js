import { describe, expect, it } from "vitest";
import { translator } from "../src/i18n/translate.js";
import {
  aboutPage,
  busiestRoutes,
  changesIndexPage,
  changesPage,
  airlinePage,
  airlinesPage,
  airportPage,
  airportsPage,
  errorsPage,
  firstPerIata,
  homePage,
  legsOf,
  llmsTxt,
  nearestAirports,
  rankingsPage,
  routePage,
  notFoundPage,
  renderPage,
  sitemapXml,
} from "./pages.js";

const TEMPLATE = `<html lang="en"><head>
<title>Flight Atlas</title>
<meta name="description" content="Home" />
<link rel="canonical" href="https://flightatlas.io/" />
<meta property="og:title" content="Home" />
<meta property="og:description" content="Home" />
<meta property="og:url" content="https://flightatlas.io/" />
<meta property="og:image:alt" content="Alt" />
<script type="application/ld+json">{"@type": "WebSite"}</script>
</head><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>`;

const ATL = {
  properties: {
    IATA: "ATL",
    City: "Atlanta",
    Name: "Hartsfield–Jackson Atlanta International Airport",
    destinations: 248,
  },
  geometry: { coordinates: [-84.42806, 33.63667] },
};

describe("firstPerIata", () => {
  it("keeps one airport per code and drops bad codes", () => {
    const f = (IATA, Name) => ({ properties: { IATA, Name } });
    const kept = firstPerIata([
      f("YBW", "Springbank"),
      f("YBW", "Bedwell Harbour"),
      f("x1", "Bad"),
    ]);
    expect(kept.map((a) => a.properties.Name)).toEqual(["Springbank"]);
  });
});

describe("renderPage", () => {
  it("gives an airport page its own head tags, structured data, and summary", () => {
    const html = renderPage(TEMPLATE, airportPage(ATL));

    expect(html).toContain(
      "<title>Atlanta Airport (ATL): 248 Nonstop Destinations &amp; Airlines</title>",
    );
    expect(html).toContain('<link rel="canonical" href="https://flightatlas.io/ATL" />');
    expect(html).toContain('<meta property="og:url" content="https://flightatlas.io/ATL" />');
    expect(html).toContain("Nonstop flights from Atlanta (ATL) to 248 destinations.");
    expect(html).toContain('"@type":"Airport"');
    expect(html).toContain('"latitude":33.63667');
    expect(html).not.toContain('"@type": "WebSite"');
    expect(html).toContain(
      "<h1>Direct flights from Hartsfield–Jackson Atlanta International Airport (ATL)</h1>",
    );
    expect(html).toContain('<script type="module" src="/assets/index.js"></script>');
  });

  it("gives the errors page its own canonical instead of the home page's", () => {
    const html = renderPage(TEMPLATE, errorsPage());

    expect(html).toContain('<link rel="canonical" href="https://flightatlas.io/errors" />');
    expect(html).toContain("<title>Wikipedia data problems | Flight Atlas</title>");
    expect(html).toContain('"@type":"WebPage"');
  });

  it("keeps the errors page in English only, out of search in other languages", () => {
    const en = renderPage(TEMPLATE, errorsPage());
    expect(en).not.toContain("noindex");
    expect(en).toContain('hreflang="x-default" href="https://flightatlas.io/errors"');
    expect(en).not.toContain('hreflang="es-419"');
    const es = renderPage(TEMPLATE, errorsPage(translator({}, "es")));
    expect(es).toContain('<meta name="robots" content="noindex" />');
  });

  it("gives every page an image description that fits the shared image", () => {
    expect(renderPage(TEMPLATE, airportPage(ATL))).toContain(
      'content="Flight Atlas: a map of direct flight routes across the Americas."',
    );
  });

  it("escapes names in HTML and in structured data", () => {
    const html = renderPage(TEMPLATE, airlinePage("XX", 'A&B "Air" <script></script>'));

    expect(html).toContain(
      "<title>A&amp;B &quot;Air&quot; &lt;script&gt;&lt;/script&gt; Routes &amp; Destinations Map</title>",
    );
    expect(html).not.toContain("<script></script>");
    expect(html).toContain("<\\/script>");
  });

  it("fails loudly when the template is missing a tag it fills in", () => {
    expect(() => renderPage("<html></html>", airportPage(ATL))).toThrow("Template is missing");
  });
});

describe("page sections", () => {
  const ROUTES = [
    ["DL", "ATL", "BOS"],
    ["DL", "ATL", "BOS"],
    ["B6", "ATL", "BOS"],
    ["DL", "ATL", "CDG"],
  ];
  const NAMES = { ATL: ATL.properties.Name, BOS: "Logan International Airport" };
  const AIRLINES = { DL: "Delta Air Lines", B6: "JetBlue" };

  it("lists an airport's airlines and destinations as links after #root", () => {
    const html = renderPage(TEMPLATE, airportPage(ATL, ROUTES, NAMES, AIRLINES));
    const about = html.slice(html.indexOf('<div id="root">'));

    expect(about).toMatch(/<\/div><section id="about"/);
    expect(about).toContain('<a href="/airline/DL">Delta Air Lines</a>: 2 destinations');
    expect(about).toContain('<a href="/airline/B6">JetBlue</a>: 1 destination');
    expect(about).toContain(
      '<a href="/BOS">Logan International Airport (BOS)</a>: Delta Air Lines, JetBlue',
    );
    expect(about).toContain("CDG: Delta Air Lines");
    expect(about).not.toContain('href="/CDG"');
    expect(html).not.toContain("noindex");
  });

  it("makes the 404 page a plain page kept out of search", () => {
    const html = renderPage(TEMPLATE, notFoundPage());
    expect(html).toContain('<meta name="robots" content="noindex" />');
    expect(html).toContain("<h1>Page not found</h1>");
    expect(html).not.toContain('<script type="module"');
  });

  it("keeps airports with few destinations out of search", () => {
    const small = { ...ATL, properties: { ...ATL.properties, destinations: 2 } };
    const html = renderPage(TEMPLATE, airportPage(small, ROUTES, NAMES, AIRLINES));
    expect(html).toContain('<meta name="robots" content="noindex" />\n</head>');
  });

  it("lists an airline's airports", () => {
    const page = airlinePage("DL", "Delta Air Lines", ROUTES, NAMES);
    expect(page.section).toContain(`<a href="/ATL">${NAMES.ATL} (ATL)</a>: 2 destinations`);
  });

  it("serves the airport directory without the app, which would send it home", () => {
    const bos = { properties: { IATA: "BOS", Name: NAMES.BOS, destinations: 156 } };
    const html = renderPage(TEMPLATE, airportsPage([ATL, bos]));

    expect(html).not.toContain('<script type="module"');
    expect(html).toContain('<link rel="canonical" href="https://flightatlas.io/airports" />');
    expect(html.indexOf('href="/ATL"')).toBeLessThan(html.indexOf('href="/BOS"'));
    expect(html).toContain(
      '<div id="root"><section id="about" class="about"><h1>All airports</h1>',
    );
  });

  it("adds the busiest airports to the home page and keeps its head", () => {
    const html = renderPage(TEMPLATE, homePage([ATL]));
    expect(html).toContain('<link rel="canonical" href="https://flightatlas.io/" />');
    expect(html).toContain("<title>Flight Atlas: direct flight route map of the Americas</title>");
    expect(html).toContain('<div id="root"><main><h1>Direct flight route map of the Americas</h1>');
    expect(html).toContain('</div><section id="about"');
    expect(html).toContain('<a href="/ATL">');
  });
});

describe("languages", () => {
  const es = translator(
    {
      "{city} Airport": "Aeropuerto de {city}",
      "{place} ({airport}): {n} Nonstop Destination & Airlines": [
        "{place} ({airport}): {n} destino sin escalas y aerolíneas",
        "{place} ({airport}): {n} destinos sin escalas y aerolíneas",
      ],
      "Flight route map": "Mapa de rutas",
    },
    "es",
  );
  const ROUTES = [["DL", "ATL", "BOS"]];
  const NAMES = { ATL: ATL.properties.Name, BOS: "Logan International Airport" };
  const AIRLINES = { DL: "Delta Air Lines" };

  it("writes a translated page at its own URL, with its own language attribute", () => {
    const html = renderPage(TEMPLATE, airportPage(ATL, ROUTES, NAMES, AIRLINES, es));
    expect(html).toContain('<html lang="es-419">');
    expect(html).toContain(
      "<title>Aeropuerto de Atlanta (ATL): 248 destinos sin escalas y aerolíneas</title>",
    );
    expect(html).toContain('<link rel="canonical" href="https://flightatlas.io/es/ATL" />');
    expect(html).toContain('"inLanguage":"es-419"');
  });

  it("names the airport by its city in headings and answers outside English", () => {
    const fr = translator(
      {
        "{city} Airport": "Aéroport de {city}",
        "Direct flights from {place} ({airport})": "Vols directs depuis l'{place} ({airport})",
      },
      "fr",
    );
    expect(airportPage(ATL, ROUTES, NAMES, AIRLINES, fr).heading).toBe(
      "Vols directs depuis l'Aéroport de Atlanta (ATL)",
    );
    expect(airportPage(ATL, ROUTES, NAMES, AIRLINES).heading).toBe(
      "Direct flights from Hartsfield–Jackson Atlanta International Airport (ATL)",
    );
  });

  it("links to the same language and to the other languages of the page", () => {
    const html = renderPage(TEMPLATE, airportPage(ATL, ROUTES, NAMES, AIRLINES, es));
    expect(html).toContain('<a href="/es/airline/DL">Delta Air Lines</a>');
    expect(html).toContain('<a href="/es/BOS">Logan International Airport (BOS)</a>');
    expect(html).toContain('<a href="/es/">Mapa de rutas</a>');
    expect(html).toContain('<a href="/ATL" hreflang="en" lang="en">English</a>');
    expect(html).toContain('<span lang="es-419">Español</span>');
  });

  it("declares every language of an indexed page, and the English one as the default", () => {
    const html = renderPage(TEMPLATE, airportPage(ATL, ROUTES, NAMES, AIRLINES, es));
    expect(html).toContain(
      '<link rel="alternate" hreflang="en" href="https://flightatlas.io/ATL" />',
    );
    expect(html).toContain(
      '<link rel="alternate" hreflang="fr-CA" href="https://flightatlas.io/fr/ATL" />',
    );
    expect(html).toContain(
      '<link rel="alternate" hreflang="x-default" href="https://flightatlas.io/ATL" />',
    );
  });

  it("declares the language for Bing and for link previews", () => {
    const html = renderPage(TEMPLATE, airportPage(ATL, ROUTES, NAMES, AIRLINES, es));
    expect(html).toContain('<meta http-equiv="content-language" content="es-419" />');
    expect(html).toContain('<meta property="og:locale" content="es_LA" />');
    expect(html).toContain('<meta property="og:locale:alternate" content="en_US" />');
    expect(html).toContain('<meta property="og:locale:alternate" content="pt_BR" />');
    // The page's own language is not listed as an alternate.
    expect(html.match(/content="es_LA"/g)).toHaveLength(1);
  });

  it("keeps the alternate locales off a page kept out of search", () => {
    const small = { ...ATL, properties: { ...ATL.properties, destinations: 2 } };
    const html = renderPage(TEMPLATE, airportPage(small, ROUTES, NAMES, AIRLINES, es));
    expect(html).toContain('<meta property="og:locale" content="es_LA" />');
    expect(html).not.toContain("og:locale:alternate");
  });

  it("gives a language its home at a slash URL", () => {
    const html = renderPage(TEMPLATE, homePage([ATL], es));
    expect(html).toContain('<link rel="canonical" href="https://flightatlas.io/es/" />');
    expect(html).toContain('hreflang="pt-BR" href="https://flightatlas.io/pt/"');
  });

  it("leaves hreflang off a page kept out of search", () => {
    const small = { ...ATL, properties: { ...ATL.properties, destinations: 2 } };
    expect(renderPage(TEMPLATE, airportPage(small, ROUTES, NAMES, AIRLINES, es))).not.toContain(
      '<link rel="alternate"',
    );
  });
});

describe("sitemapXml", () => {
  it("lists each route in every language with its date and its alternates", () => {
    const xml = sitemapXml([{ route: "/" }, { route: "/ATL" }], "2026-10-13");
    expect(xml.match(/<url>/g)).toHaveLength(8);
    expect(xml).toContain("<loc>https://flightatlas.io/ATL</loc>");
    expect(xml).toContain("<loc>https://flightatlas.io/es/ATL</loc>");
    expect(xml).toContain("<loc>https://flightatlas.io/fr/</loc>");
    expect(xml).toContain("<lastmod>2026-10-13</lastmod>");
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="pt-BR" href="https://flightatlas.io/pt/ATL"/>',
    );
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
  });

  it("lists an English-only route once, without alternates", () => {
    const xml = sitemapXml([{ route: "/docs", locales: ["en"] }], "2026-10-13");
    expect(xml.match(/<url>/g)).toHaveLength(1);
    expect(xml).not.toContain("xhtml:link");
  });
});

describe("titles and descriptions", () => {
  const MONTH = { year: 2026, month: 11 };
  const TUS = {
    properties: {
      IATA: "TUS",
      City: "Tucson",
      Name: "Tucson International Airport",
      destinations: 4,
    },
    geometry: { coordinates: [-110.94, 32.12] },
  };
  const LHR = {
    properties: { IATA: "LHR", City: null, Name: "Heathrow Airport", destinations: 2 },
    geometry: { coordinates: [-0.46, 51.47] },
  };
  const AIRLINES = {
    WN: "Southwest",
    DL: "Delta",
    AA: "American",
    UA: "United",
    BA: "British Airways",
  };
  const ROWS = [
    ["WN", "TUS", "DAL"],
    ["WN", "TUS", "LAS"],
    ["DL", "TUS", "ATL"],
    ["AA", "TUS", "DFW"],
    ["UA", "TUS", "DEN"],
  ];

  it("counts an airport's destinations and names its biggest airlines and the data month", () => {
    const page = airportPage(TUS, ROWS, {}, AIRLINES, undefined, { month: MONTH });
    expect(page.title).toBe("Tucson Airport (TUS): 4 Nonstop Destinations & Airlines");
    expect(page.description).toBe(
      "Nonstop flights from Tucson (TUS) to 4 destinations on 4 airlines, including Southwest, American, and Delta. Route map updated November 2026.",
    );
  });

  it("opens the section with a dated, sourced answer to quote", () => {
    const tus = {
      ...TUS,
      properties: { ...TUS.properties, url: "https://en.wikipedia.org/wiki/TUS" },
    };
    const { section } = airportPage(tus, ROWS, {}, AIRLINES, undefined, { month: MONTH });
    expect(section).toContain(
      "<h3>Where can I fly nonstop from Tucson (TUS)?</h3><p>Tucson International Airport (TUS) has nonstop flights to 4 destinations on 4 airlines as of November 2026. Destinations with the most airlines:",
    );
    expect(section).toContain(
      "<h3>Which airlines fly nonstop from Tucson (TUS)?</h3><p>Airlines with the most destinations: Southwest (2), American (1), and Delta (1).</p><ul>",
    );
    expect(section).toContain(
      '<p>Source: <a href="https://en.wikipedia.org/wiki/TUS">Wikipedia</a> destination tables.</p>',
    );
    const airline = airlinePage("WN", "Southwest", ROWS.slice(0, 2), {}, undefined, {
      month: MONTH,
    });
    expect(airline.section).toContain(
      "<p>Southwest flies nonstop from 1 airport as of November 2026.</p>",
    );
  });

  it("describes the page, its breadcrumbs, and its destinations as structured data", () => {
    const names = { TUS: "Tucson International Airport", DAL: "Dallas Love Field" };
    const { data } = airportPage(TUS, ROWS, names, AIRLINES, undefined, { month: MONTH });
    const [webPage, airport, destinations] = data["@graph"];
    expect(webPage).toMatchObject({ "@type": "WebPage", dateModified: "2026-11-01" });
    expect(webPage.breadcrumb.itemListElement.map((c) => c.item)).toEqual([
      "https://flightatlas.io/",
      "https://flightatlas.io/airports",
      "https://flightatlas.io/TUS",
    ]);
    expect(airport).toMatchObject({ "@type": "Airport", iataCode: "TUS" });
    expect(destinations.numberOfItems).toBe(5);
    const faq = data["@graph"].at(-1);
    expect(faq["@type"]).toBe("FAQPage");
    expect(faq.mainEntity[1]).toEqual({
      "@type": "Question",
      name: "Which airlines fly nonstop from Tucson (TUS)?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Airlines with the most destinations: Southwest (2), American (1), and Delta (1).",
      },
    });
    expect(destinations.itemListElement[1]).toEqual({
      "@type": "ListItem",
      position: 2,
      name: "Dallas Love Field",
      url: "https://flightatlas.io/DAL",
    });
  });

  it("lists the airports with flights to it", () => {
    const inbound = [
      ["WN", "DAL", "TUS"],
      ["AA", "DFW", "TUS"],
      ["WN", "LAS", "TUS"],
    ];
    const names = { DAL: "Dallas Love Field" };
    const { section } = airportPage(TUS, ROWS, names, AIRLINES, undefined, { inbound });
    expect(section).toContain(
      '<h3>Which airports have nonstop flights to Tucson (TUS)?</h3><p>3 airports list nonstop flights to TUS.</p><ul><li><a href="/DAL">Dallas Love Field (DAL)</a>: Southwest</li><li>DFW: American</li>',
    );
  });

  it("lists every airline when there are three or fewer", () => {
    const page = airportPage(TUS, ROWS.slice(0, 3), {}, AIRLINES);
    expect(page.description).toBe(
      "Nonstop flights from Tucson (TUS) to 4 destinations on Southwest and Delta.",
    );
  });

  it("says an airport or airline outside the Americas is covered only to the Americas", () => {
    const rows = [
      ["BA", "LHR", "JFK"],
      ["BA", "LHR", "BOS"],
      ["BA", "JFK", "LHR"],
    ];
    const coords = { LHR: [-0.46, 51.47], JFK: [-73.78, 40.64], BOS: [-71, 42.36] };
    const airport = airportPage(LHR, rows.slice(0, 2), {}, AIRLINES);
    expect(airport.title).toBe("Heathrow Airport (LHR) to the Americas: 2 Nonstop Routes");
    expect(airport.heading).toBe("Flights from Heathrow Airport (LHR) to the Americas");
    expect(airport.description).toContain("to 2 destinations in the Americas on British Airways.");
    const airline = airlinePage("BA", "British Airways", rows, {}, undefined, { coords });
    expect(airline.title).toBe("British Airways Routes to the Americas | Flight Atlas");
    expect(airline.heading).toBe("British Airways (BA) routes to the Americas");
    const delta = airlinePage(
      "DL",
      "Delta",
      [
        ["DL", "JFK", "LHR"],
        ["DL", "JFK", "BOS"],
        ["DL", "BOS", "JFK"],
      ],
      {},
      undefined,
      { coords },
    );
    expect(delta.title).toBe("Delta Routes & Destinations Map | Flight Atlas");
  });
});

describe("airportPage", () => {
  it("uses the singular for one destination", () => {
    const page = airportPage({ ...ATL, properties: { ...ATL.properties, destinations: 1 } });
    expect(page.summary).toBe(
      "Hartsfield–Jackson Atlanta International Airport has direct flights to 1 destination.",
    );
  });
});

describe("route changes", () => {
  const CHANGES = {
    from: { year: 2026, month: 11 },
    to: { year: 2026, month: 12 },
    added: [
      ["WN", "TUS", "DAL"],
      ["WN", "DAL", "TUS"],
    ],
    lost: [["DL", "TUS", "ATL"]],
  };
  const NAMES = { TUS: "Tucson International Airport", DAL: "Dallas Love Field" };
  const AIRLINES = { WN: "Southwest", DL: "Delta" };
  const TUS = {
    properties: { IATA: "TUS", City: "Tucson", Name: NAMES.TUS, destinations: 4 },
    geometry: { coordinates: [-110.94, 32.12] },
  };

  it("writes a page per month with each route once, both directions together", () => {
    const page = changesPage(CHANGES, NAMES, AIRLINES);
    expect(page.path).toBe("changes/2026-12");
    expect(page.title).toBe("New and dropped nonstop routes, December 2026 | Flight Atlas");
    expect(page.section).toContain("1 new route and 1 dropped route since November 2026.");
    expect(page.section.match(/Southwest: /g)).toHaveLength(1);
    expect(page.section).toContain("<h2>Lost routes</h2><ul><li>Delta: ");
  });

  it("asks what changed on an airport's page, linking the month's page", () => {
    const { section } = airportPage(TUS, [["WN", "TUS", "DAL"]], NAMES, AIRLINES, undefined, {
      changes: CHANGES,
    });
    expect(section).toContain("<h3>What changed at Tucson (TUS) in December 2026?</h3>");
    expect(section).toContain('<a href="/changes/2026-12">Every route change in December 2026</a>');
  });

  it("lists every month's changes, newest first, on /changes", () => {
    const earlier = { ...CHANGES, from: { year: 2026, month: 10 }, to: { year: 2026, month: 11 } };
    const { path, section } = changesIndexPage([CHANGES, earlier]);
    expect(path).toBe("changes");
    expect(section).toContain(
      '<li><a href="/changes/2026-12">December 2026</a>: 1 new route and 1 dropped route since November 2026.</li><li><a href="/changes/2026-11">',
    );
  });

  it("adds nothing while there is only one month", () => {
    const { section, data } = airportPage(TUS, [["WN", "TUS", "DAL"]], NAMES, AIRLINES);
    expect(section).not.toContain("What changed");
    expect(JSON.stringify(data)).not.toContain("What changed");
  });
});

describe("airlinesPage", () => {
  it("lists every airline alphabetically with its airport count, without the app", () => {
    const html = renderPage(
      TEMPLATE,
      airlinesPage([
        { code: "UA", name: "United Airlines", airports: 1 },
        { code: "DL", name: "Delta Air Lines", airports: 317 },
      ]),
    );
    expect(html).not.toContain('<script type="module"');
    expect(html).toContain(
      '<li><a href="/airline/DL">Delta Air Lines (DL)</a>: 317 airports</li><li><a href="/airline/UA">United Airlines (UA)</a>: 1 airport</li>',
    );
  });
});

describe("route pages", () => {
  const f = (IATA, City, coordinates) => ({
    properties: { IATA, City, Name: `${City} Airport`, destinations: 9 },
    geometry: { coordinates },
  });
  const TUS = f("TUS", "Tucson", [-110.94, 32.12]);
  const DAL = f("DAL", "Dallas", [-96.85, 32.85]);

  it("names the airlines and the distance, and links back the other way", () => {
    const page = routePage(
      TUS,
      DAL,
      [["WN", "TUS", "DAL"]],
      { TUS: "Tucson", DAL: "Dallas" },
      { WN: "Southwest" },
      undefined,
      {
        month: { year: 2026, month: 11 },
      },
    );
    expect(page.path).toBe("TUS/DAL");
    expect(page.title).toBe("Tucson (TUS) to Dallas (DAL): Nonstop Flights & Airlines");
    expect(page.locales).toEqual(["en"]);
    expect(page.description).toBe(
      "1 airline flies nonstop from Tucson (TUS) to Dallas (DAL): Southwest. The flight covers 822 miles. Route map updated November 2026.",
    );
    expect(page.section).toContain('<a href="/DAL/TUS">DAL to TUS</a>');
  });

  it("picks the routes with the most airlines whose airports both have pages", () => {
    const legs = [
      ["WN", "TUS", "DAL"],
      ["AA", "TUS", "DFW"],
      ["DL", "TUS", "DFW"],
      ["UA", "TUS", "XXX"],
      ["AA", "TUS", "XXX"],
      ["AA", "TUS", "XXX"],
    ];
    const names = { TUS: 1, DAL: 1, DFW: 1 };
    expect(busiestRoutes(legs, names, 1)).toEqual([["TUS", "DFW"]]);
    expect(busiestRoutes(legs, names)).toEqual([]);
  });
});

describe("rankingsPage", () => {
  it("ranks airports by destinations and by airlines in numbered lists", () => {
    const f = (IATA, destinations, airlines) => ({
      properties: { IATA, Name: IATA, destinations, airlines },
    });
    const { section } = rankingsPage(
      [f("AAA", 10, 1), f("BBB", 5, 4), f("CCC", 20, 2)],
      undefined,
      2,
    );
    expect(section).toContain(
      '<h2>Most nonstop destinations</h2><ol><li><a href="/CCC">CCC (CCC)</a>: 20 destinations</li><li><a href="/AAA">',
    );
    expect(section).toContain(
      '<h2>Most airlines</h2><ol><li><a href="/BBB">BBB (BBB)</a>: 4 airlines</li><li><a href="/CCC">',
    );
    expect(section).not.toContain("1 airline<");
  });
});

describe("nearestAirports", () => {
  it("lists the closest other airports first", () => {
    const f = (IATA, coordinates) => ({ properties: { IATA }, geometry: { coordinates } });
    const near = nearestAirports(
      [
        f("JFK", [-73.78, 40.64]),
        f("LGA", [-73.87, 40.78]),
        f("EWR", [-74.17, 40.69]),
        f("LAX", [-118.4, 33.94]),
      ],
      2,
    );
    expect(near.JFK).toEqual(["LGA", "EWR"]);
    expect(near.LAX).toEqual(["EWR", "LGA"]);
  });
});

describe("aboutPage", () => {
  it("is a plain page with its links, linked from every page's footer", () => {
    const html = renderPage(TEMPLATE, aboutPage());
    expect(html).not.toContain('<script type="module"');
    expect(html).toContain("<h1>About Flight Atlas</h1>");
    expect(html).toContain('<a href="/errors">data problems</a>');
    expect(html).toContain('<a href="https://github.com/winstonhoyle/flight-atlas">GitHub</a>');
    expect(airportPage(ATL, [["DL", "ATL", "BOS"]]).section).toContain('<a href="/about">');
  });
});

describe("llmsTxt", () => {
  it("describes the site with the data's counts, and without them while the API is down", () => {
    const text = llmsTxt({ airports: 1200, airlines: 340, month: { year: 2026, month: 11 } });
    expect(text).toMatch(/^# Flight Atlas\n\n> /);
    expect(text).toContain("The data for November 2026 covers 1200 airports and 340 airlines.");
    expect(text).toContain("https://flightatlas.io/openapi.yaml");
    expect(text).toContain("listed under [data problems](https://flightatlas.io/errors).");
    expect(llmsTxt(null)).not.toContain("covers");
  });
});

describe("legsOf", () => {
  it("makes a row per airline and drops the seasonal or charter marker", () => {
    expect(legsOf([["ATL", "BOS", ["DL", "AA:s"]]])).toEqual([
      ["DL", "ATL", "BOS"],
      ["AA", "ATL", "BOS"],
    ]);
  });
});
