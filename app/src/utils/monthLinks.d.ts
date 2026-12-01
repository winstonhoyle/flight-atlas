import type { MonthOption, RouteChange } from "@/types";

type YearMonth = { year: number; month: number };
/** A month as the build has it, or as the app does, with a zero-padded `month`. */
type AnyMonth = YearMonth | MonthOption;
export type MonthView =
  { month: string } | { from: string; to: string; show: RouteChange; unreadable?: "1" };

export const ROUTE_CHANGES: RouteChange[];
export const monthIndex: (month: AnyMonth) => number;
export const monthKey: (month: AnyMonth) => string;
export const snapshotParams: (month: AnyMonth | null) => URLSearchParams;
export const parseMonthKey: (key: string | null | undefined) => YearMonth | null;
export const parseMonths: (search: string) => MonthView | null;
export const monthsQuery: (view: MonthView | null) => string;
export const errorsUrl: (anchor: string, month: AnyMonth | null) => string;
