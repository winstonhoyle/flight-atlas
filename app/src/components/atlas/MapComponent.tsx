import { LanguageDialog } from "@/components/common/LanguageDialog";
import { useI18n } from "@/i18n/context";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Feature from "ol/Feature";
import OlMap from "ol/Map";
import Overlay from "ol/Overlay";
import { defaults as defaultControls } from "ol/control/defaults";
import type { Coordinate } from "ol/coordinate";
import { isEmpty, type Extent } from "ol/extent";
import LineString from "ol/geom/LineString";
import Point from "ol/geom/Point";
import DragPan from "ol/interaction/DragPan";
import { defaults as defaultInteractions } from "ol/interaction/defaults";
import type Layer from "ol/layer/Layer";
import TileLayer from "ol/layer/Tile";
import type { Pixel } from "ol/pixel";
import { fromLonLat } from "ol/proj";
import VectorSource from "ol/source/Vector";
import XYZ from "ol/source/XYZ";
import "ol/ol.css";
import type { Position } from "geojson";

import { ATTRIBUTION, AMERICAS_EXTENT, MAX_ZOOM, TILE_URL, createView } from "./basemap";
import { Legend } from "./Legend";
import { createLayers, layerList, routesExtent, type MapLayers } from "./mapLayers";
import { ListDialog } from "./ListDialog";
import { OverlayPanel } from "./OverlayPanel";
import { ProblemNotice } from "./ProblemNotice";
import { RouteInfo } from "./RouteInfo";
import { WelcomeDialog } from "./WelcomeDialog";
import tooltipStyles from "./AirportTooltip.module.css";
import styles from "./MapComponent.module.css";

import { IconButton } from "@/components/common/IconButton";

import { useAtlasData, useCompareData } from "@/hooks/useAtlasData";
import { useConfirmedChanges } from "@/hooks/useConfirmedChanges";
import { useMonths } from "@/hooks/useMonths";
import { useMonthView } from "@/hooks/useMonthView";
import { useRenderer } from "@/hooks/useRenderer";
import { airlineSources, airlinesOn, routesFor, useRoutes } from "@/hooks/useRoutes";
import { useSelectionUrl } from "@/hooks/useSelectionUrl";
import { InfoIcon, LanguageIcon } from "@/icons";
import type { AirlineSummary, Airport, Compare, RouteProperties, RouteRow } from "@/types";
import { LIST_HASH, takePageText } from "@/utils/pageText";
import { routeLine } from "@/utils/geo";
import { monthsQuery } from "@/utils/monthLinks";
import { airlineAnchor, errorsUrl } from "@/utils/problems";
import {
  changedAirports,
  changeProblems,
  rawChanges,
  shownChanges,
  uniqueRoutes,
} from "@/utils/routeChanges";
import { fliesFromAbroad } from "@/i18n/pageText";
import { selectionHeading, selectionTitle, type SelectionNames } from "@/utils/selectionPath";
import { EMPTY_SELECTION, buildSelectionPath, type Selection } from "@/utils/selectionUrl";

const HIT_TOLERANCE = 8;
// Roughly half a tooltip's width and its height, in pixels.
const TOOLTIP_ROOM = [150, 60];
const WORLD_WIDTH = 2 * 20037508.342789244;

const animationMs = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 600);

type RouteMatch = (route: RouteProperties) => boolean;

const routeGeometry = ([a, b]: Position[]) =>
  new LineString(routeLine(a, b).map((p) => fromLonLat(p)));

/** The copy of x (one per world wrap) closest to `near`. */
const nearestCopy = (x: number, near: number) =>
  x + WORLD_WIDTH * Math.round((near - x) / WORLD_WIDTH);

const fitTo = (map: OlMap | null, extent: Extent, padding = 40) => {
  if (!map || isEmpty(extent)) return;
  const area = map.getViewport().getBoundingClientRect();
  const panel = document.getElementById("overlay-panel")?.getBoundingClientRect();
  const atSide = panel && panel.width < area.width / 2;
  const legend = document.getElementById("legend")?.getBoundingClientRect();
  map.getView().fit(extent, {
    padding: [
      panel && !atSide ? panel.bottom - area.top + padding : padding,
      panel && atSide ? area.right - panel.left + padding : padding,
      legend ? area.bottom - legend.top + padding : padding,
      padding,
    ],
    maxZoom: MAX_ZOOM,
    duration: animationMs(),
  });
};

const resetView = (map: OlMap | null) => fitTo(map, AMERICAS_EXTENT);

const airportAt = (map: OlMap, layer: Layer | null, pixel: Pixel, coordinate: Coordinate) => {
  if (!layer) return null;
  let nearest: Airport | null = null;
  let best = Infinity;
  for (const f of map.getFeaturesAtPixel(pixel, {
    layerFilter: (l) => l === layer,
    hitTolerance: HIT_TOLERANCE,
  })) {
    const [x, y] = (f.getGeometry() as Point).getCoordinates();
    const d = Math.hypot(nearestCopy(x, coordinate[0]) - coordinate[0], y - coordinate[1]);
    if (d < best) [best, nearest] = [d, f.get("airport") as Airport];
  }
  return nearest;
};

// Gray airports, and those whose own page lists no routes though other pages fly there.
const isUnreadable = (airport: Airport) => airport.properties.destinations === 0;

const pageText = takePageText();

export const MapComponent = () => {
  const i18n = useI18n();
  const { t, tn, href } = i18n;
  const [selectedAirport, setSelectedAirport] = useState<Airport | null>(null);
  const [selectedAirline, setSelectedAirline] = useState("");
  const [showLanguages, setShowLanguages] = useState(false);
  const [showWelcome, setShowWelcome] = useState(() => !localStorage.getItem("hasVisited"));
  const [destinationAirport, setDestinationAirport] = useState<Airport | null>(null);
  const [hovered, setHovered] = useState<Airport | null>(null);
  // An airport in the URL that isn't on the map, kept to explain why.
  const [unmapped, setUnmapped] = useState("");
  const [listOpen, setListOpen] = useState(pageText.open);
  const [staticHeading, setStaticHeading] = useState(pageText.heading);

  useEffect(() => {
    localStorage.setItem("hasVisited", "true");
  }, []);

  const { months, loading: monthsLoading, error: monthsError } = useMonths();
  const monthView = useMonthView(months, !monthsLoading);
  const { chosen: chosenSnapshot, compare, snapshot, view } = monthView;
  const {
    airports: monthAirports,
    routes: monthRows,
    problems: monthProblems,
    airlines: monthAirlines,
    loading,
    error: dataError,
  } = useAtlasData(chosenSnapshot);
  const earlier = useCompareData(compare?.from ?? null);
  const confirmed = useConfirmedChanges(compare?.from ?? null, snapshot, months);
  // A lost route's airline may be missing from the later month.
  const airlines = useMemo(
    () => ({ ...earlier.airlines, ...monthAirlines }),
    [earlier.airlines, monthAirlines],
  );

  const changes = useMemo(() => {
    if (!compare || !monthRows || !earlier.routes || confirmed.loading) return null;
    return (
      confirmed.changes ??
      rawChanges(
        { routes: earlier.routes, problems: earlier.problems },
        { routes: monthRows, problems: monthProblems },
      )
    );
  }, [
    compare,
    monthRows,
    monthProblems,
    earlier.routes,
    earlier.problems,
    confirmed.changes,
    confirmed.loading,
  ]);
  const changedRows = useMemo(
    () => compare && changes && shownChanges(changes, compare),
    [compare, changes],
  );

  const changed = useMemo(
    () => changedRows && changedAirports(changedRows, monthAirports, earlier.airports),
    [changedRows, monthAirports, earlier.airports],
  );

  const airports = changed ?? monthAirports;
  const routeRows = changedRows ?? monthRows;
  // A new route may be missing from the earlier month's data, a lost one from the later month's.
  const problems = compare?.show === "added" ? earlier.problems : monthProblems;
  const problemsMonth = compare?.show === "added" ? compare.from : snapshot;

  const routes = useRoutes(selectedAirport, selectedAirline, routeRows, airports, !!changed);
  const sources = useMemo(
    () => (selectedAirline ? airlineSources(routeRows, selectedAirline) : null),
    [routeRows, selectedAirline],
  );

  const targetRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<OlMap | null>(null);

  const onClick = useEffectEvent((airport: Airport | null) => {
    if (!airport) return;
    if (selectedAirport) {
      if (airport.properties.IATA !== selectedAirport.properties.IATA)
        setDestinationAirport(airport);
      return;
    }
    if (isUnreadable(airport)) return setUnmapped(airport.properties.IATA);
    if (selectedAirline && !sources?.has(airport.properties.IATA)) return;
    setSelectedAirport(airport);
  });

  const [map] = useState(() => {
    const tooltipElement = document.createElement("div");
    const tooltip = new Overlay({
      element: tooltipElement,
      positioning: "bottom-center",
      offset: [0, -10],
      stopEvent: false,
    });
    return {
      routesSource: new VectorSource(),
      airportsSource: new VectorSource(),
      highlightSource: new VectorSource(),
      tooltip,
      tooltipElement,
    };
  });
  const { routesSource, airportsSource, highlightSource } = map;
  const [renderer, setRenderer] = useRenderer();
  const airportsLayerRef = useRef<Layer | null>(null);

  useEffect(() => {
    const { tooltip } = map;
    const olMap = new OlMap({
      target: targetRef.current!,
      layers: [new TileLayer({ source: new XYZ({ url: TILE_URL, attributions: ATTRIBUTION }) })],
      overlays: [tooltip],
      view: createView(),
      controls: defaultControls({
        zoom: false,
        rotate: false,
        attributionOptions: { collapsible: false },
      }),
      interactions: defaultInteractions({
        altShiftDragRotate: false,
        pinchRotate: false,
        dragPan: false,
      }).extend([new DragPan()]),
    });
    const hover = (airport: Airport | null, coordinate: Coordinate, [px, py]: Pixel) => {
      const below = py < TOOLTIP_ROOM[1];
      const width = olMap.getSize()![0];
      const side =
        px < TOOLTIP_ROOM[0] ? "left" : px > width - TOOLTIP_ROOM[0] ? "right" : "center";
      tooltip.setPositioning(`${below ? "top" : "bottom"}-${side}`);
      tooltip.setOffset([0, below ? 10 : -10]);
      setHovered(airport);
      const [x, y] = airport ? fromLonLat(airport.geometry.coordinates) : [0, 0];
      tooltip.setPosition(airport ? [nearestCopy(x, coordinate[0]), y] : undefined);
      olMap.getViewport().style.cursor = airport ? "pointer" : "";
    };
    olMap.on("pointermove", (e) => {
      if (e.dragging || (e.originalEvent as PointerEvent).pointerType !== "mouse") return;
      hover(
        airportAt(olMap, airportsLayerRef.current, e.pixel, e.coordinate),
        e.coordinate,
        e.pixel,
      );
    });
    olMap.on("click", (e) =>
      onClick(airportAt(olMap, airportsLayerRef.current, e.pixel, e.coordinate)),
    );
    const leave = () => hover(null, [0, 0], [0, 0]);
    olMap.getViewport().addEventListener("mouseleave", leave);
    mapRef.current = olMap;
    return () => {
      olMap.getViewport().removeEventListener("mouseleave", leave);
      olMap.setTarget(undefined);
      mapRef.current = null;
    };
  }, [map]);

  // A browser that can't start the GPU layers gets canvas ones.
  const layers = useMemo(() => {
    try {
      return createLayers(renderer, map);
    } catch {
      return createLayers("canvas", map);
    }
  }, [renderer, map]);

  const previousLayers = useRef<MapLayers | null>(null);
  useEffect(() => {
    const olMap = mapRef.current!;
    const stale = previousLayers.current;
    if (stale && stale !== layers) layerList(stale).forEach((layer) => layer.dispose());
    previousLayers.current = layers;
    layerList(layers).forEach((layer) => olMap.addLayer(layer));
    airportsLayerRef.current = layers.airports;
    return () => {
      layerList(layers).forEach((layer) => olMap.removeLayer(layer));
      airportsLayerRef.current = null;
    };
  }, [layers]);

  const locked = loading || monthsLoading || earlier.loading || confirmed.loading;

  const changeCompare = (next: Compare | null) => {
    monthView.setCompare(next);
    setSelectedAirport(null);
    setDestinationAirport(null);
  };

  // Airports whose pages gave no routes, so they're off the map; drawn gray to show why.
  const unreadableAirports = useMemo<Airport[]>(() => {
    if (changed) return [];
    const mapped = new Set(
      monthAirports.filter((a) => !isUnreadable(a)).map((a) => a.properties.IATA),
    );
    const found = new Map<string, Airport>();
    for (const p of monthProblems) {
      if (!p.airport || !p.coordinates || mapped.has(p.airport) || found.has(p.airport)) continue;
      found.set(p.airport, {
        type: "Feature",
        geometry: { type: "Point", coordinates: p.coordinates },
        properties: {
          FAA: null,
          IATA: p.airport,
          Name: p.airport_name ?? p.airport,
          url: "",
          destinations: 0,
        },
      });
    }
    return [...found.values()];
  }, [changed, monthAirports, monthProblems]);

  const findAirport = (iata: string) => airports.find((a) => a.properties.IATA === iata) ?? null;

  const selection = {
    airport: selectedAirport?.properties.IATA ?? "",
    destination: destinationAirport?.properties.IATA ?? "",
    airline: selectedAirline,
  };
  // From the month's data, not the compared routes, so the title matches the airport's own page.
  const names = useMemo<SelectionNames>(() => {
    const find = (iata?: string) =>
      iata ? [...monthAirports, ...earlier.airports].find((a) => a.properties.IATA === iata) : null;
    const coords = Object.fromEntries(
      [...earlier.airports, ...monthAirports].map((a) => [
        a.properties.IATA,
        a.geometry.coordinates,
      ]),
    );
    return {
      airport: find(selectedAirport?.properties.IATA),
      destination: find(destinationAirport?.properties.IATA),
      airlineName: airlines[selectedAirline],
      airlineAbroad:
        !!selectedAirline &&
        fliesFromAbroad(
          [monthRows, earlier.routes]
            .map((rows) => (rows ?? []).filter(([code]) => code === selectedAirline))
            .find((rows) => rows.length) ?? [],
          coords,
        ),
    };
  }, [
    selectedAirport,
    destinationAirport,
    selectedAirline,
    monthAirports,
    monthRows,
    earlier.airports,
    earlier.routes,
    airlines,
  ]);

  useSelectionUrl({
    ready: monthView.applied && !locked && !dataError && !earlier.error && monthAirports.length > 0,
    selection,
    view,
    readMonths: monthView.readUrl,
    title: selectionTitle(i18n, selection, names),
    resolve: ({ airport, destination, airline }) => {
      const found = findAirport(airport);
      if (airport && (!found || isUnreadable(found))) {
        setUnmapped(airport);
        return EMPTY_SELECTION;
      }
      return {
        airport,
        destination:
          airport &&
          findAirport(destination) &&
          (!routeRows || routeRows.some(([, src, dst]) => src === airport && dst === destination))
            ? destination
            : "",
        airline:
          airline in airlines &&
          (!airport || !routeRows || airlineSources(routeRows, airline).has(airport))
            ? airline
            : "",
      };
    },
    apply: (selection: Selection) => {
      setStaticHeading(null);
      setSelectedAirport(findAirport(selection.airport));
      setDestinationAirport(selection.destination ? findAirport(selection.destination) : null);
      setSelectedAirline(selection.airline);
    },
  });

  const routeFeatures = useMemo(
    () =>
      (routes?.features ?? []).map(
        (f) =>
          new Feature({
            geometry: routeGeometry(f.geometry.coordinates),
            dashed: f.properties.service ? 1 : 0,
            ...f.properties,
          }),
      ),
    [routes],
  );

  useEffect(() => {
    routesSource.clear();
    routesSource.addFeatures(
      selectedAirline
        ? routeFeatures.filter((f) => f.get("airline_code") === selectedAirline)
        : routeFeatures,
    );
  }, [routeFeatures, selectedAirline, routesSource]);

  useEffect(() => {
    if (selectedAirport && destinationAirport) {
      const ends = [selectedAirport, destinationAirport].map((a) => a.geometry.coordinates);
      fitTo(mapRef.current, routeGeometry(ends).getExtent(), 60);
    } else if (routes) {
      fitTo(mapRef.current, routesExtent(routesSource));
    } else {
      resetView(mapRef.current);
    }
  }, [routes, selectedAirline, selectedAirport, destinationAirport, routesSource]);

  const highlight = useMemo<RouteMatch | null>(() => {
    const between =
      (a: string, b: string): RouteMatch =>
      ({ src_airport: src, dst_airport: dst }) =>
        (src === a && dst === b) || (src === b && dst === a);
    const selectedIATA = selectedAirport?.properties.IATA;
    if (selectedIATA && destinationAirport)
      return between(selectedIATA, destinationAirport.properties.IATA);
    if (!hovered) return null;
    const hoveredIATA = hovered.properties.IATA;
    if (selectedIATA && selectedIATA !== hoveredIATA) return between(selectedIATA, hoveredIATA);
    const target = selectedIATA ?? hoveredIATA;
    return ({ src_airport: src, dst_airport: dst }) => src === target || dst === target;
  }, [hovered, selectedAirport, destinationAirport]);

  useEffect(() => {
    layers.routes.setWeight((routes?.features.length ?? 0) > 200 ? 1 : 2);
  }, [layers, routes]);

  // The highlighted routes draw on a layer of their own, so hovering doesn't restyle every route.
  useEffect(() => {
    highlightSource.clear();
    if (!highlight) return;
    highlightSource.addFeatures(
      routesSource
        .getFeatures()
        .filter((f) =>
          highlight({
            airline_code: f.get("airline_code"),
            src_airport: f.get("src_airport"),
            dst_airport: f.get("dst_airport"),
          }),
        )
        .map((f) => f.clone()),
    );
  }, [highlight, routeFeatures, selectedAirline, routesSource, highlightSource]);

  // Empty means show every airport.
  const filteredAirports = useMemo(() => {
    if (!routes || (!selectedAirport && !selectedAirline)) return [];
    const codes = new Set<string>();
    routes.features.forEach(({ properties: p }) => {
      if (!selectedAirline || p.airline_code === selectedAirline) {
        codes.add(p.src_airport);
        codes.add(p.dst_airport);
      }
    });
    return airports.filter((a) => codes.has(a.properties.IATA));
  }, [routes, airports, selectedAirport, selectedAirline]);

  const visibleAirports = useMemo(
    () => (filteredAirports.length ? filteredAirports : airports.filter((a) => !isUnreadable(a))),
    [filteredAirports, airports],
  );

  useEffect(() => {
    const feature = (airport: Airport, unreadable: boolean) =>
      new Feature({
        geometry: new Point(fromLonLat(airport.geometry.coordinates)),
        airport,
        destinations: airport.properties.destinations || 0,
        unreadable: unreadable ? 1 : 0,
        changed: changed ? 1 : 0,
      });
    airportsSource.clear();
    airportsSource.addFeatures([
      ...visibleAirports.map((airport) => feature(airport, isUnreadable(airport))),
      ...(filteredAirports.length ? [] : unreadableAirports.map((a) => feature(a, true))),
    ]);
  }, [visibleAirports, filteredAirports, unreadableAirports, changed, airportsSource]);

  // What the map draws before an airline is picked, so picking one still offers the rest.
  const filteredAirlines = useMemo<AirlineSummary[]>(() => {
    const shown = routesFor(selectedAirport, "", routeRows, airports, true);
    return shown ? airlinesOn(shown, airlines) : [];
  }, [selectedAirport, routeRows, airports, airlines]);

  if (unmapped && (selectedAirport || selectedAirline)) setUnmapped("");

  const notice = useMemo(() => {
    const plural = (n: number) =>
      tn("{n} Wikipedia data problem", "{n} Wikipedia data problems", n);
    if (changed) {
      // The whole comparison's count is too broad to act on; show it once narrowed down.
      if (!selectedAirport && !selectedAirline) return null;
      const shown = (routes?.features ?? [])
        .filter((f) => !selectedAirline || f.properties.airline_code === selectedAirline)
        .map(({ properties: p }): RouteRow => [p.airline_code, p.src_airport, p.dst_airport]);
      const found = changeProblems(shown, problems);
      return (
        found.length > 0 && (
          <ProblemNotice
            text={
              confirmed.changes && !compare?.unreadable
                ? plural(found.length)
                : t("{problems} in {month} may explain some of these changes.", {
                    problems: plural(found.length),
                    month: problemsMonth?.label ?? "",
                  })
            }
            href={href(
              errorsUrl(selectedAirport?.properties.IATA ?? found[0].airport!, problemsMonth),
            )}
          />
        )
      );
    }
    if (selectedAirport) {
      const iata = selectedAirport.properties.IATA;
      const count = problems.filter((p) => p.airport === iata).length;
      return (
        count > 0 && (
          <ProblemNotice text={plural(count)} href={href(errorsUrl(iata, chosenSnapshot))} />
        )
      );
    }
    if (selectedAirline) {
      const name = airlines[selectedAirline];
      const count = problems.filter((p) => p.airline === name).length;
      return (
        count > 0 && (
          <ProblemNotice
            text={plural(count)}
            href={href(errorsUrl(airlineAnchor(name), chosenSnapshot))}
          />
        )
      );
    }
    const found = problems.find((p) => p.airport === unmapped);
    return (
      unmapped &&
      found && (
        <ProblemNotice
          text={t("{airport} isn’t on the map: its Wikipedia routes couldn’t be read.", {
            airport: `${found.airport_name ?? unmapped} (${unmapped})`,
          })}
          href={href(errorsUrl(unmapped, chosenSnapshot))}
        />
      )
    );
  }, [
    changed,
    compare,
    confirmed.changes,
    routes,
    problemsMonth,
    selectedAirport,
    selectedAirline,
    unmapped,
    problems,
    airlines,
    chosenSnapshot,
    t,
    tn,
    href,
  ]);

  const handleBack = () => {
    if (destinationAirport) return setDestinationAirport(null);
    setSelectedAirline("");
    if (!selectedAirline) setSelectedAirport(null);
  };

  const showList = () => {
    const { airport, airline } = selection;
    const path = href(
      buildSelectionPath({ airport, destination: "", airline: airport ? "" : airline }),
    );
    if (pageText.isAbout(path)) return setListOpen(true);
    const { pathname, search } = window.location;
    window.location.assign(`${path}${LIST_HASH}`);
    // Only the hash changed, which loads nothing.
    if (pathname === path && !search) window.location.reload();
  };

  const exploreFrom = (airport: Airport) => {
    setSelectedAirport(airport);
    setDestinationAirport(null);
    setSelectedAirline("");
  };
  // This page without its language prefix, for the language links.
  const pagePath = buildSelectionPath(selection) + monthsQuery(view);

  return (
    <div className={styles.container}>
      <div ref={targetRef} className={styles.map} aria-busy={locked} />
      {locked && (
        <div className={styles.loading} aria-hidden>
          <span className={styles.loadingLabel}>Loading airports and routes…</span>
        </div>
      )}
      {createPortal(
        hovered && (
          <div className={tooltipStyles.tooltip}>
            <strong className={tooltipStyles.name}>{hovered.properties.Name}</strong>
            <span>
              {hovered.properties.IATA} ·{" "}
              {isUnreadable(hovered)
                ? t("routes unreadable")
                : tn("{n} destination", "{n} destinations", hovered.properties.destinations)}
            </span>
          </div>
        ),
        map.tooltipElement,
      )}

      {!changed && <Legend />}

      <OverlayPanel
        heading={staticHeading ?? selectionHeading(i18n, selection, names)}
        airports={airports}
        selectedAirport={selectedAirport}
        setSelectedAirport={setSelectedAirport}
        setSelectedAirline={setSelectedAirline}
        selectedAirline={selectedAirline}
        airlineSources={sources}
        filteredAirlines={filteredAirlines}
        handleBack={handleBack}
        routes={routes}
        destinationAirport={destinationAirport}
        setDestinationAirport={setDestinationAirport}
        monthOptions={months}
        snapshot={snapshot}
        setSnapshot={monthView.setSnapshot}
        compare={compare}
        setCompare={changeCompare}
        changeCount={changedRows && uniqueRoutes(changedRows).length}
        unreadableCount={
          compare && changes ? uniqueRoutes(changes.unreadable[compare.show]).length : 0
        }
        unconfirmed={!!changedRows && !confirmed.changes}
        currentHref={
          monthView.isCurrent
            ? null
            : // A departed page has no routes now, and would open on its last month again.
              href(monthView.departed ? "/" : buildSelectionPath(selection))
        }
        onList={pageText.element ? showList : undefined}
        loading={locked}
        error={monthsError || dataError || earlier.error}
        renderer={renderer}
        onRendererChange={setRenderer}
      >
        {monthView.missing.length > 0 && snapshot && (
          <ProblemNotice
            text={t("There is no data for {months}, so the map shows {newest}.", {
              months: monthView.missing.join(", "),
              newest: snapshot.label,
            })}
          />
        )}
        {!destinationAirport && notice}
        {selectedAirport && destinationAirport && routes && (
          <RouteInfo
            selectedAirport={selectedAirport}
            destinationAirport={destinationAirport}
            airlines={airlines}
            routes={routes}
            onClose={handleBack}
            onExplore={exploreFrom}
          />
        )}
      </OverlayPanel>

      <IconButton
        label={t("Language")}
        variant="floating"
        className={styles.languageButton}
        onClick={() => setShowLanguages(true)}
      >
        <LanguageIcon />
      </IconButton>

      <IconButton
        label={t("About Flight Atlas")}
        variant="floating"
        className={styles.infoButton}
        onClick={() => setShowWelcome(true)}
      >
        <InfoIcon />
      </IconButton>

      <LanguageDialog
        open={showLanguages}
        onClose={() => setShowLanguages(false)}
        path={pagePath}
      />

      {pageText.element && (
        <ListDialog open={listOpen} onClose={() => setListOpen(false)} text={pageText.element} />
      )}

      <WelcomeDialog open={showWelcome} onClose={() => setShowWelcome(false)} path={pagePath} />
    </div>
  );
};
