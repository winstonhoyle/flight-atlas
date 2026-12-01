import { useState } from "react";
import { monthLabel } from "@/i18n/pageText";
import { tagOf } from "@/i18n/translate";
import type { Compare, MonthOption } from "@/types";
import { monthKey, parseMonthKey, parseMonths, type MonthView } from "@/utils/monthLinks";

type State = {
  /** The month picked or linked to; `null` follows the newest. */
  chosen: MonthOption | null;
  compare: Compare | null;
  /** Labels of the months the link named that have no data. */
  missing: string[];
};

const NEWEST: State = { chosen: null, compare: null, missing: [] };

/** The months a link asks for, or the newest one when any of them has no data. */
const viewState = (view: MonthView | null, months: MonthOption[]): State => {
  if (!view) return NEWEST;
  const find = (key: string) => months.find((m) => monthKey(m) === key);
  const keys = "month" in view ? [view.month] : [view.from, view.to];
  const missing = keys.filter((key) => !find(key));
  if (missing.length) {
    const tag = tagOf(window.location.pathname);
    return {
      ...NEWEST,
      missing: missing.map((key) => {
        const { year, month } = parseMonthKey(key)!;
        return monthLabel(tag, year, month);
      }),
    };
  }
  return "month" in view
    ? { ...NEWEST, chosen: find(view.month)! }
    : {
        chosen: find(view.to)!,
        compare: {
          from: find(view.from)!,
          show: view.show,
          ...(view.unreadable && { unreadable: true }),
        },
        missing: [],
      };
};

/** A departed page names its last month for links that name none. */
const pageMonths = (): MonthView | null =>
  parseMonths(`?month=${document.getElementById("root")?.dataset.month ?? ""}`);

/** The month shown and the one it's compared with, starting from the URL's once the months have loaded. */
export const useMonthView = (months: MonthOption[], ready: boolean) => {
  const [state, setState] = useState<State | null>(null);
  if (ready && !state)
    setState(viewState(parseMonths(window.location.search) ?? pageMonths(), months));

  const { chosen, compare, missing } = state ?? NEWEST;
  const snapshot = chosen ?? months[0] ?? null;
  const isNewest = (m: MonthOption | null) => !!m && monthKey(m) === monthKey(months[0]);

  const view: MonthView | null =
    compare && snapshot
      ? {
          from: monthKey(compare.from),
          to: monthKey(snapshot),
          show: compare.show,
          ...(compare.unreadable && { unreadable: "1" }),
        }
      : chosen && { month: monthKey(chosen) };

  return {
    /** False until the URL's months have been read. */
    applied: state !== null,
    chosen,
    compare,
    missing,
    snapshot,
    view,
    /** Whether this page is of an airport or airline the newest month doesn't have. */
    departed: pageMonths() !== null,
    isCurrent: !compare && (!chosen || isNewest(chosen)),
    setSnapshot: (next: MonthOption) =>
      setState({ chosen: !compare && isNewest(next) ? null : next, compare, missing: [] }),
    setCompare: (next: Compare | null) =>
      setState({
        chosen: next || !isNewest(chosen) ? chosen : null,
        compare: next,
        missing: [],
      }),
    /** Reads the URL's months again, after Back or Forward. */
    readUrl: () => setState(viewState(parseMonths(window.location.search), months)),
  };
};
