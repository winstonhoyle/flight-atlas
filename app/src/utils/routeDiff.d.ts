import type { Problem, RouteChange, RouteRow } from "@/types";

type Row = [string, string, string, ...unknown[]];
type YearMonth = { year: number; month: number };

export type Waiting = {
  row: RouteRow;
  listedBy: string;
  was: "listed" | "unlisted";
  since: YearMonth;
};

/** A route a problem on this airport's page may hide now (`lost`) or may have hidden before (`added`). */
export type Unreadable = { row: RouteRow; airport: string; change: RouteChange };

export type Changes = Record<RouteChange, RouteRow[]> & {
  unreadable: Record<RouteChange, RouteRow[]>;
};

export type MonthlyChanges = {
  from: YearMonth;
  to: YearMonth;
  added: RouteRow[];
  lost: RouteRow[];
  waiting: Waiting[];
  unreadable: Unreadable[];
};

export const pairKey: (row: Row) => string;
export const uniqueRoutes: <R extends Row>(rows: R[]) => R[];
export const routeChanges: <R extends Row>(from: R[], to: R[]) => { added: R[]; lost: R[] };
export const changeProblems: <P extends Pick<Problem, "airport">>(
  rows: RouteRow[],
  problems: P[],
) => P[];
export const newProblems: (from: Problem[], to: Problem[]) => Problem[];
export const isUnreadPage: (problem: Pick<Problem, "kind">) => boolean;
export const monthlyChanges: (
  snapshots: (YearMonth & {
    rows: RouteRow[];
    problems: (Pick<Problem, "kind" | "airport"> & Partial<Problem>)[];
  })[],
) => MonthlyChanges[];
export const combineChanges: (
  months: Pick<MonthlyChanges, "added" | "lost" | "unreadable">[],
) => Changes;
