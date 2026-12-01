import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as renderer from "@/utils/renderer";
import type { Airport, Compare, MonthOption, Routes } from "@/types";
import { OverlayPanel } from "./OverlayPanel";

const airport = (IATA: string, Name = IATA, City?: string): Airport => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [0, 0] },
  properties: { FAA: IATA, IATA, Name, City, url: "", destinations: 1 },
});

const route = (airline_code: string, dst_airport: string): Routes["features"][number] => ({
  type: "Feature",
  geometry: { type: "LineString", coordinates: [] },
  properties: { airline_code, src_airport: "GSO", dst_airport },
});

const month = (n: number): MonthOption => ({
  label: `${["August", "September", "October"][n - 8]} 2026`,
  month: String(n).padStart(2, "0"),
  year: 2026,
});
const MONTHS = [month(10), month(9), month(8)];

const setup = (selection: {
  airport?: Airport;
  destination?: Airport;
  airline?: string;
  routes?: Routes;
  sources?: Set<string>;
  months?: MonthOption[];
  compare?: Compare;
}) => {
  const props = {
    airports: [
      airport("GSO"),
      airport("DCA"),
      airport("ORD"),
      airport("BOS", "Logan International Airport", "Boston"),
    ],
    selectedAirport: selection.airport ?? null,
    destinationAirport: selection.destination ?? null,
    selectedAirline: selection.airline ?? "",
    airlineSources: selection.sources ?? null,
    filteredAirlines: [{ code: "AA", name: "American Airlines", destinations: 1 }],
    setSelectedAirport: vi.fn(),
    setDestinationAirport: vi.fn(),
    setSelectedAirline: vi.fn(),
    handleBack: vi.fn(),
    routes: selection.routes ?? null,
    monthOptions: selection.months ?? [],
    snapshot: selection.months?.[0] ?? null,
    setSnapshot: vi.fn(),
    compare: selection.compare ?? null,
    setCompare: vi.fn(),
    changeCount: selection.compare ? 2 : null,
    unreadableCount: 0,
    unconfirmed: false,
    currentHref: null as string | null,
    loading: false,
    error: null,
    onRendererChange: vi.fn(),
  };
  const view = render(<OverlayPanel {...props} />);
  return {
    ...props,
    rerender: (next: Partial<typeof props>) => view.rerender(<OverlayPanel {...props} {...next} />),
  };
};

afterEach(() => {
  vi.restoreAllMocks();
});

const clear = async (label: string) => {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.keyboard("{Backspace}");
};

describe("OverlayPanel", () => {
  it("clearing the origin clears the whole selection", async () => {
    const props = setup({ airport: airport("GSO"), destination: airport("DCA") });
    await clear("Origin airport");
    expect(props.setSelectedAirport).toHaveBeenCalledWith(null);
    expect(props.setDestinationAirport).toHaveBeenCalledWith(null);
    expect(props.handleBack).not.toHaveBeenCalled();
  });

  it("clearing the airline keeps the airport", async () => {
    const props = setup({ airport: airport("GSO"), airline: "AA" });
    await clear("Airline");
    expect(props.setSelectedAirline).toHaveBeenCalledWith("");
    expect(props.setSelectedAirport).not.toHaveBeenCalled();
  });

  it("has nothing to clear on All airlines", async () => {
    const props = setup({ airport: airport("GSO") });
    await clear("Airline");
    expect(props.handleBack).not.toHaveBeenCalled();
    expect(props.setSelectedAirport).not.toHaveBeenCalled();
  });

  it("offers only the chosen airline's destinations", async () => {
    setup({
      airport: airport("GSO"),
      airline: "AA",
      routes: {
        type: "FeatureCollection",
        features: [route("AA", "DCA"), route("UA", "ORD")],
      },
    });
    await userEvent.click(screen.getByRole("combobox", { name: "Destination airport" }));
    expect(screen.getByRole("option", { name: "DCA (DCA)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "ORD (ORD)" })).not.toBeInTheDocument();
  });

  it("offers only the airports the chosen airline flies from", async () => {
    setup({ airline: "AA", sources: new Set(["GSO", "BOS"]) });
    await userEvent.click(screen.getByRole("combobox", { name: "Origin airport" }));
    expect(screen.getByRole("option", { name: "GSO (GSO)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "DCA (DCA)" })).not.toBeInTheDocument();
  });

  it("keeps the airline when another origin is chosen", async () => {
    const props = setup({
      airport: airport("GSO"),
      airline: "AA",
      sources: new Set(["GSO", "BOS"]),
    });
    await userEvent.click(screen.getByRole("combobox", { name: "Origin airport" }));
    await userEvent.click(
      screen.getByRole("option", { name: "Logan International Airport (BOS)" }),
    );
    expect(props.setSelectedAirport).toHaveBeenCalled();
    expect(props.setSelectedAirline).not.toHaveBeenCalled();
  });

  it("finds an airport by its city", async () => {
    setup({});
    await userEvent.type(screen.getByRole("combobox", { name: "Origin airport" }), "boston");
    expect(
      screen.getByRole("option", { name: "Logan International Airport (BOS)" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "GSO (GSO)" })).not.toBeInTheDocument();
  });

  it("collapses on small screens when an airport is chosen", () => {
    const width = window.innerWidth;
    window.innerWidth = 375;
    try {
      const { rerender } = setup({});
      expect(screen.getByRole("combobox", { name: "Origin airport" })).toBeInTheDocument();
      rerender({ selectedAirport: airport("GSO") });
      expect(screen.queryByRole("combobox", { name: "Origin airport" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Expand panel" })).toBeInTheDocument();
    } finally {
      window.innerWidth = width;
    }
  });

  it("stays open on wide screens when an airport is chosen", () => {
    const { rerender } = setup({});
    rerender({ selectedAirport: airport("GSO") });
    expect(screen.getByRole("combobox", { name: "Origin airport" })).toBeInTheDocument();
  });

  it("can't compare with only one month", async () => {
    setup({ months: [month(10)] });
    await userEvent.click(screen.getByRole("button", { name: "Advanced" }));
    expect(screen.getByRole("checkbox", { name: "Compare months" })).toBeDisabled();
  });

  it("compares with the month before by default", async () => {
    const props = setup({ months: MONTHS });
    await userEvent.click(screen.getByRole("button", { name: "Advanced" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Compare months" }));
    expect(props.setCompare).toHaveBeenCalledWith({ from: MONTHS[1], show: "added" });
  });

  it("offers only earlier months and switches to lost routes", async () => {
    const compare: Compare = { from: MONTHS[1], show: "added" };
    const props = setup({ months: MONTHS, compare });
    await userEvent.click(screen.getByRole("button", { name: "Advanced" }));
    await userEvent.click(screen.getByRole("combobox", { name: "From month" }));
    expect(screen.getByRole("option", { name: "Aug 2026" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Oct 2026" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Lost routes" }));
    expect(props.setCompare).toHaveBeenCalledWith({ ...compare, show: "lost" });
  });

  it("offers GPU drawing under Advanced", async () => {
    vi.spyOn(renderer, "canWebGL").mockReturnValue(true);
    const { onRendererChange } = setup({});
    await userEvent.click(screen.getByRole("button", { name: "Advanced" }));
    const box = screen.getByRole("checkbox", { name: "Draw the map with your GPU" });
    expect(box).not.toBeChecked();
    await userEvent.click(box);
    expect(onRendererChange).toHaveBeenCalledWith("webgl");
  });

  it("has no GPU choice without WebGL", async () => {
    vi.spyOn(renderer, "canWebGL").mockReturnValue(false);
    setup({});
    await userEvent.click(screen.getByRole("button", { name: "Advanced" }));
    expect(screen.queryByRole("checkbox", { name: "Draw the map with your GPU" })).toBeNull();
  });

  it("links a pinned month to the routes now and marks unchecked counts, with Advanced closed", () => {
    const { rerender } = setup({ months: MONTHS });
    expect(screen.queryByRole("link", { name: "Routes now" })).toBeNull();
    rerender({ unconfirmed: true, currentHref: "/airline/F9" });
    expect(screen.getByRole("link", { name: "Routes now" })).toHaveAttribute("href", "/airline/F9");
    expect(screen.getByText(/counts are unconfirmed/)).toBeInTheDocument();
  });

  it("hides unreadable routes unless the reader unchecks the box", async () => {
    const compare: Compare = { from: MONTHS[1], show: "lost" };
    const { setCompare, rerender } = setup({ months: MONTHS, compare });
    rerender({ unreadableCount: 3 });
    expect(screen.queryByText(/Includes 3 unreadable routes/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Advanced" }));
    const name = /Hide unreadable routes/;
    rerender({ unreadableCount: 0 });
    expect(screen.queryByRole("checkbox", { name })).toBeNull();
    rerender({ unreadableCount: 3 });
    const box = screen.getByRole("checkbox", { name: "Hide unreadable routes (3)" });
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(setCompare).toHaveBeenCalledWith({ ...compare, unreadable: true });
    rerender({ unreadableCount: 3, compare: { ...compare, unreadable: true } });
    expect(screen.getByText(/Includes 3 unreadable routes/)).toBeInTheDocument();
  });
});
