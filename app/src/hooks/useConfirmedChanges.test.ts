import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MonthOption } from "@/types";
import { useConfirmedChanges } from "./useConfirmedChanges";

const month = (m: string): MonthOption => ({ year: 2026, month: m, label: m });
const [OCT, NOV, DEC] = ["10", "11", "12"].map(month);
const MONTHS = [DEC, NOV, OCT];
const ROW = ["DL", "ATL", "BOS"];

const OTHER = ["AA", "ATL", "BOS"];
const BOTH = [OTHER, ["AA", "BOS", "ATL"]];

const FILES: Record<string, object> = {
  "/data/changes/2026-11.json": {
    from: "2026-10",
    to: "2026-11",
    added: [ROW],
    lost: [],
    unreadable: [],
  },
  "/data/changes/2026-12.json": {
    from: "2026-11",
    to: "2026-12",
    added: [],
    lost: [ROW],
    unreadable: [{ row: OTHER, airport: "ATL", change: "lost" }],
  },
};

const load = async (from: MonthOption, to: MonthOption, files = FILES) => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url in files ? Response.json(files[url]) : new Response("<!doctype html>"),
    ),
  );
  const { result } = renderHook(() => useConfirmedChanges(from, to, MONTHS));
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result.current.changes;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useConfirmedChanges", () => {
  it("reads a month's file", async () => {
    expect(await load(NOV, DEC)).toEqual({
      added: [],
      lost: [ROW],
      unreadable: { added: [], lost: BOTH },
    });
  });

  it("cancels a route gained then lost over several months", async () => {
    expect(await load(OCT, DEC)).toEqual({
      added: [],
      lost: [],
      unreadable: { added: [], lost: BOTH },
    });
  });

  it("has none when a file is missing or doesn't start at the month before", async () => {
    expect(await load(NOV, DEC, {})).toBeNull();
    const stale = { ...FILES["/data/changes/2026-12.json"], from: "2026-10" };
    expect(await load(NOV, DEC, { "/data/changes/2026-12.json": stale })).toBeNull();
  });
});
