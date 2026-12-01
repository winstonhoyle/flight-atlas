import { act, renderHook } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "@/i18n/I18nProvider";
import { localeOf } from "@/i18n/translate";
import type { MonthOption } from "@/types";
import { EMPTY_SELECTION, type Selection } from "@/utils/selectionPath";
import { useMonthView } from "./useMonthView";
import { useSelectionUrl } from "./useSelectionUrl";

const month = (year: number, m: string): MonthOption => ({ year, month: m, label: `${year}-${m}` });
const NOV = month(2026, "11");
const DEC = month(2026, "12");
const MARCH = month(2027, "03");

// Which airlines each month has: Norse left after November.
const airlinesOf = (m: MonthOption | null) => (m === NOV ? ["F9", "N0"] : ["F9"]);

const useAtlas = ({ months, loaded }: { months: MonthOption[]; loaded: boolean }) => {
  const monthView = useMonthView(months, months.length > 0);
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const known = [
    ...airlinesOf(monthView.snapshot),
    ...(monthView.compare ? airlinesOf(monthView.compare.from) : []),
  ];
  useSelectionUrl({
    ready: monthView.applied && loaded,
    selection,
    view: monthView.view,
    readMonths: monthView.readUrl,
    resolve: (wanted) => (known.includes(wanted.airline) ? wanted : EMPTY_SELECTION),
    apply: setSelection,
    title: "",
  });
  return { ...monthView, selection, setSelection };
};

const open = (url: string, months: MonthOption[], loaded = true) => {
  window.history.replaceState(null, "", url);
  return renderHook(useAtlas, {
    initialProps: { months, loaded },
    wrapper: ({ children }: { children: ReactNode }) => (
      <I18nProvider locale={localeOf(window.location.pathname)}>{children}</I18nProvider>
    ),
  });
};

const url = () => window.location.pathname + window.location.search;
const select = (airline: string): Selection => ({ ...EMPTY_SELECTION, airline });
const LINK = "/airline/F9?from=2026-11&to=2026-12&show=lost";

const goBack = () =>
  act(async () => {
    const popped = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
    window.history.back();
    await popped;
  });

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("links that keep their month", () => {
  it.each(["", "/es", "/fr", "/pt"])("opens %s links on their months in March", (locale) => {
    const { result } = open(locale + LINK, [MARCH, DEC, NOV]);
    expect(result.current).toMatchObject({
      snapshot: DEC,
      compare: { from: NOV, show: "lost" },
      selection: { airline: "F9" },
      isCurrent: false,
    });
    expect(url()).toBe(locale + LINK);
  });

  it("keeps the months in the URL while they are still the newest", () => {
    const { result } = open(LINK, [DEC, NOV]);
    expect(result.current.compare?.from).toBe(NOV);
    act(() => result.current.setSelection(EMPTY_SELECTION));
    expect(url()).toBe("/?from=2026-11&to=2026-12&show=lost");
    const pinned = open("/airline/F9?month=2026-12", [DEC, NOV]);
    expect(url()).toBe("/airline/F9?month=2026-12");
    expect(pinned.result.current.isCurrent).toBe(true);
  });

  it("waits for the linked month's data before checking the selection", () => {
    const { result, rerender } = open("/airline/N0?month=2026-11", [DEC, NOV], false);
    expect(url()).toBe("/airline/N0?month=2026-11");
    rerender({ months: [DEC, NOV], loaded: true });
    expect(result.current.selection.airline).toBe("N0");
  });

  it("keeps the choice to show unreadable routes", () => {
    const { result } = open(`${LINK}&unreadable=1`, [DEC, NOV]);
    expect(result.current.compare?.unreadable).toBe(true);
    expect(url()).toBe(`${LINK}&unreadable=1`);
    act(() => result.current.setCompare({ from: NOV, show: "lost", unreadable: false }));
    expect(url()).toBe(LINK);
  });

  it("finds a departed airline in the compared month", () => {
    const { result } = open("/airline/N0?from=2026-11&to=2026-12&show=lost", [DEC, NOV]);
    expect(result.current.selection.airline).toBe("N0");
  });

  it("opens a departed page on the month it names", () => {
    document.getElementById("root")!.dataset.month = "2026-11";
    const { result } = open("/airline/N0", [DEC, NOV]);
    expect(result.current).toMatchObject({ departed: true, selection: { airline: "N0" } });
    expect(url()).toBe("/airline/N0?month=2026-11");
  });

  it.each(["?month=2026-07", "?from=2026-07&to=2026-12&show=lost"])(
    "shows the newest month and says so when %s has no data",
    (query) => {
      const { result } = open(`/airline/F9${query}`, [DEC, NOV]);
      expect(result.current).toMatchObject({
        snapshot: DEC,
        compare: null,
        missing: ["July 2026"],
      });
      expect(url()).toBe("/airline/F9");
    },
  );

  it("returns to the plain path when the comparison is turned off in the newest month", () => {
    const { result } = open(LINK, [DEC, NOV]);
    act(() => result.current.setCompare(null));
    expect(url()).toBe("/airline/F9");
    act(() => result.current.setSnapshot(NOV));
    expect(url()).toBe("/airline/F9?month=2026-11");
    act(() => result.current.setSnapshot(DEC));
    expect(url()).toBe("/airline/F9");
  });

  it("restores the months and the selection on Back", async () => {
    const { result } = open("/airline/N0?month=2026-11", [DEC, NOV]);
    act(() => {
      result.current.setSnapshot(DEC);
      result.current.setSelection(select("F9"));
    });
    expect(url()).toBe("/airline/F9");
    await goBack();
    expect(url()).toBe("/airline/N0?month=2026-11");
    expect(result.current).toMatchObject({ snapshot: NOV, selection: { airline: "N0" } });
  });

  it("restores added after lost on Back without pushing the old selection", async () => {
    const { result } = open(LINK, [DEC, NOV]);
    act(() => {
      result.current.setCompare({ from: NOV, show: "added" });
      result.current.setSelection(EMPTY_SELECTION);
    });
    const { length } = window.history;
    await goBack();
    expect(url()).toBe(LINK);
    expect(result.current.selection.airline).toBe("F9");
    expect(window.history.length).toBe(length);
  });

  it("leaves other parameters alone until the view changes", () => {
    open("/airline/F9?utm_source=news", [DEC, NOV]);
    expect(url()).toBe("/airline/F9?utm_source=news");
  });
});
