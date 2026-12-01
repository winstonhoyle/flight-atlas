import { useEffect, useState } from "react";
import { fetchChanges } from "@/services/api";
import type { MonthOption } from "@/types";
import { monthIndex } from "@/utils/months";
import { monthKey } from "@/utils/monthLinks";
import { combineChanges, type Changes } from "@/utils/routeChanges";

/** The confirmed changes between two months, or `null` when the build has no file for one between them. */
const load = async (from: MonthOption, to: MonthOption, months: MonthOption[]) => {
  const between = months
    .filter((m) => monthIndex(m) > monthIndex(from) && monthIndex(m) <= monthIndex(to))
    .sort((a, b) => monthIndex(a) - monthIndex(b));
  const files = await Promise.all(between.map((m) => fetchChanges(monthKey(m))));
  // Each file must start where the one before it ended, or a month's changes are missing.
  const starts = [from, ...between].map(monthKey);
  return files.every((file, i) => file.from === starts[i]) ? combineChanges(files) : null;
};

export const useConfirmedChanges = (
  from: MonthOption | null,
  to: MonthOption | null,
  months: MonthOption[],
) => {
  const [result, setResult] = useState<{ key: string; changes: Changes | null } | null>(null);
  const key = from && to ? `${monthKey(from)}:${monthKey(to)}` : "";

  useEffect(() => {
    if (!from || !to) return;
    let cancelled = false;
    load(from, to, months)
      .catch(() => null)
      .then((changes) => !cancelled && setResult({ key, changes }));
    return () => {
      cancelled = true;
    };
    // The key holds both months.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, months]);

  const current = key && result?.key === key ? result : null;
  return { changes: current?.changes ?? null, loading: !!key && !current };
};
