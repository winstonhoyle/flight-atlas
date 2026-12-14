// Page titles and headings, shared by the app and by scripts/pages.js so the two always agree.

const BRAND = "Flight Atlas";
const MAX_TITLE = 60;

/** Adds the brand only while the title stays short enough to show whole in search results. */
export const branded = (text) =>
  text.length + BRAND.length + 3 <= MAX_TITLE ? `${text} | ${BRAND}` : text;

// shortcut: a box, not a country; it puts east Greenland outside and Samoa inside. Use the scraper's Country once airports.json has it.
/** Whether a [lon, lat] point is in the Americas. */
export const inAmericas = ([lon, lat]) => lon >= -180 && lon <= -30 && lat >= -60;

/**
 * Whether most of an airline's [airline, src, dst] rows touch an airport outside the Americas: a
 * foreign airline the data only covers to and from the Americas. `coords` maps IATA to [lon, lat].
 */
export const fliesFromAbroad = (rows, coords) => {
  const abroad = rows.filter(([, src, dst]) =>
    [src, dst].some((code) => coords[code] && !inAmericas(coords[code])),
  );
  return abroad.length * 2 > rows.length;
};

/** "November 2026" in the page's language. `month` is 1 to 12. */
export const monthLabel = (tag, year, month) =>
  new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    Date.UTC(year, month - 1),
  );

/** The longest city and name that leaves the airport's code within MAX_TITLE. */
const MAX_PLACE = 36;

/** Lowercase words without accents or punctuation, padded so that `includes` matches whole words. */
const words = (text) =>
  ` ${text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** "Toronto Pearson International Airport" without what kind of airport it is. */
const AIRPORT_KIND =
  /(\s+(International|Regional|Municipal|National|Water))*\s+(Airport|Airfield|Aerodrome|Heliport|Seaplane Base|Space Base|Flight Centre|Jetport|Sunport)$/;

/**
 * The city with the airport's own name, as people search for either: "Bogotá El Dorado", "Toronto
 * Pearson". The city alone when the name has it further in (Hartsfield–Jackson Atlanta), when the
 * city has the name (Sandy Lake First Nation), or when the result is too long for a title.
 */
export const cityAndName = ({ City, Name }) => {
  const own = Name.replace(/\s*\([^)]*\)/g, "").replace(AIRPORT_KIND, "");
  // "Washington, D.C." is "Washington" in an airport's name.
  const city = words(City.split(",")[0]);
  if (words(City).includes(words(own))) return City;
  const both = words(own).startsWith(city) ? own : `${City} ${own}`;
  const cityInside = both !== own && words(own).includes(city);
  return cityInside || both.length > MAX_PLACE ? City : both;
};

const place = ({ t }, p) => (p.City ? t("{city} Airport", { city: cityAndName(p) }) : p.Name);

/** The airport's name for a heading: Wikipedia's English name in English, "Aeropuerto de Boston Logan" elsewhere. */
export const airportName = (i18n, p) => (i18n.locale === "en" ? p.Name : place(i18n, p));

/** `p` is an airport's properties, `coordinates` its [lon, lat]. */
export const airportTitle = (i18n, p, coordinates) => {
  const vars = { place: place(i18n, p), airport: p.IATA };
  return branded(
    inAmericas(coordinates)
      ? i18n.tn(
          "{place} ({airport}): {n} Nonstop Destination & Airlines",
          "{place} ({airport}): {n} Nonstop Destinations & Airlines",
          p.destinations,
          vars,
        )
      : i18n.tn(
          "{place} ({airport}) to the Americas: {n} Nonstop Route",
          "{place} ({airport}) to the Americas: {n} Nonstop Routes",
          p.destinations,
          vars,
        ),
  );
};

export const airlineTitle = ({ t }, airline, abroad) =>
  branded(
    abroad
      ? t("{airline} Routes to the Americas", { airline })
      : t("{airline} Routes & Destinations Map", { airline }),
  );

export const airportHeading = (i18n, p, coordinates) => {
  const vars = { place: airportName(i18n, p), airport: p.IATA };
  return inAmericas(coordinates)
    ? i18n.t("Direct flights from {place} ({airport})", vars)
    : i18n.t("Flights from {place} ({airport}) to the Americas", vars);
};

export const airlineHeading = ({ t }, airline, code, abroad) =>
  abroad
    ? t("{airline} ({code}) routes to the Americas", { airline, code })
    : t("{airline} ({code}) routes", { airline, code });

const named = (i18n, p, name) => `${name(i18n, p)} (${p.IATA})`;
const city = (i18n, p) => p.City || p.Name;

/** `/TUS/DAL`: "Tucson (TUS) to Dallas (DAL): Nonstop Flights & Airlines". */
export const routeTitle = (i18n, from, to) =>
  branded(
    i18n.t("{from} to {to}: Nonstop Flights & Airlines", {
      from: named(i18n, from, city),
      to: named(i18n, to, city),
    }),
  );

export const routeHeading = (i18n, from, to) =>
  i18n.t("Nonstop flights from {from} to {to}", {
    from: named(i18n, from, airportName),
    to: named(i18n, to, airportName),
  });

export const homeHeading = ({ t }) => t("Direct flight route map of the Americas");
