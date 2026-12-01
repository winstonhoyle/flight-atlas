// Plain JS, so scripts/ can use it at build time; the types are in monthLinks.d.ts.

/** "2026-09" for `{ year, month }`, whether the month is a number or "09". */
export const monthKey = ({ year, month }) => `${year}-${String(month).padStart(2, "0")}`;

/** Orders months across years: a later month has a larger index. */
export const monthIndex = ({ year, month }) => year * 12 + Number(month);

/** The API's parameters for a month; none asks for the newest. */
export const snapshotParams = (month) => {
  if (!month) return new URLSearchParams();
  const [year, number] = monthKey(month).split("-");
  return new URLSearchParams({ year, month: number });
};

/** The month `monthKey` wrote, or null. */
export const parseMonthKey = (key) => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key ?? "");
  return match && { year: Number(match[1]), month: Number(match[2]) };
};

/** What a comparison can show. */
export const ROUTE_CHANGES = ["added", "lost"];

/** The months a link names: a comparison, one month, or null for the newest. Keys, such as "2026-09". */
export const parseMonths = (search) => {
  const params = new URLSearchParams(search);
  const [from, to, month] = ["from", "to", "month"].map((name) => {
    const key = params.get(name);
    return parseMonthKey(key) && key;
  });
  const show = params.get("show");
  if (from && to && from < to && ROUTE_CHANGES.includes(show)) {
    return { from, to, show, ...(params.get("unreadable") === "1" && { unreadable: "1" }) };
  }
  return month ? { month } : null;
};

/** The query `parseMonths` reads, with its "?", or nothing for the newest month. */
export const monthsQuery = (view) => (view ? `?${new URLSearchParams(view)}` : "");

/** A month's `/errors` page at one airport or airline. */
export const errorsUrl = (anchor, month) => {
  const query = month ? `?year=${month.year}&month=${Number(month.month)}` : "";
  return `/errors${query}#${anchor}`;
};
