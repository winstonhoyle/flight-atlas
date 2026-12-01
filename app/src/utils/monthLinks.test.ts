import { describe, expect, it } from "vitest";
import { monthKey, monthsQuery, parseMonths } from "./monthLinks";

describe("month links", () => {
  it.each([
    "?from=2026-11&to=2026-12&show=lost",
    "?from=2025-12&to=2026-03&show=added",
    "?from=2026-11&to=2026-12&show=lost&unreadable=1",
    "?month=2026-12",
  ])("reads what it writes: %s", (query) => expect(monthsQuery(parseMonths(query))).toBe(query));

  it.each([
    "",
    "?month=2026-13",
    "?from=2026-11&to=2026-12&show=unreadable",
    "?month=2026-1",
    "?from=2026-12&to=2026-11&show=lost",
    "?from=2026-12&to=2026-12&show=lost",
    "?from=2026-11&to=2026-12&show=all",
    "?from=2026-11&show=lost",
    "?utm_source=x",
  ])("ignores %s", (query) => expect(parseMonths(query)).toBeNull());

  it("writes nothing for the newest month", () => {
    expect(monthsQuery(null)).toBe("");
    expect(monthKey({ year: 2026, month: 9 })).toBe(
      monthKey({ year: 2026, month: "09", label: "" }),
    );
  });
});
