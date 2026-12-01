// Draws an article's routes as an SVG. Colors and type come from the `.map` rules in index.css.
import { routeLine } from "../src/utils/geo.js";
import LAND from "./land.json" with { type: "json" };
import { escapeHtml } from "./pages.js";

// `--fa-article-map-width` is the same, so the text isn't drawn below its size.
const WIDTH = 640;
const [MIN_HEIGHT, MAX_HEIGHT] = [320, 560];
const PADDING = 36;
// A map is never zoomed in past this many degrees across.
const MIN_DEGREES = 8;
const MAX_LATITUDE = 85;
const DOT = 3.5;
// A code at 13px, with its outline.
const LABEL = { width: 32, height: 15 };

/** Web Mercator, as the live map, with the world one unit wide and y pointing down. */
const project = ([lng, lat]) => {
  const limited = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat));
  return [lng / 360, -Math.log(Math.tan(Math.PI / 4 + (limited * Math.PI) / 360)) / (2 * Math.PI)];
};

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The points at least `gap` pixels apart, and both ends. */
const thinned = (points, gap) => {
  const kept = [];
  points.forEach((point, i) => {
    const last = i === points.length - 1;
    if (last || !kept.length || distance(point, kept.at(-1)) >= gap) kept.push(point);
  });
  return kept;
};

const number = (n) => String(Math.round(n * 10) / 10);
const pathOf = (points, text = number) =>
  `M${points.map((point) => point.map(text).join(" ")).join("L")}`;

/** A ring cut to the side of a line where `sign * point[axis] >= sign * limit`. */
const cut = (ring, axis, limit, sign) =>
  ring.flatMap((point, i) => {
    const before = ring.at(i - 1);
    const inside = (p) => sign * p[axis] >= sign * limit;
    const crossing = () => {
      const f = (limit - before[axis]) / (point[axis] - before[axis]);
      return before.map((v, j) => v + f * (point[j] - v));
    };
    return [
      ...(inside(point) === inside(before) ? [] : [crossing()]),
      ...(inside(point) ? [point] : []),
    ];
  });

/** Every copy of these lines, one per turn of the world, that may show in the frame, in pixels. */
const linesInFrame = (lines, place, height) =>
  lines.flatMap((line) =>
    [-360, 0, 360].flatMap((turn) => {
      const points = [];
      for (let i = 0; i < line.length; i += 2) {
        points.push(place([line[i] / 100 + turn, line[i + 1] / 100]));
      }
      const outside =
        points.every(([x]) => x < -1) ||
        points.every(([x]) => x > WIDTH + 1) ||
        points.every(([, y]) => y < -1) ||
        points.every(([, y]) => y > height + 1);
      return outside ? [] : [points];
    }),
  );

const whole = (n) => String(Math.round(n));

const landPath = (place, height) =>
  linesInFrame(LAND.land, place, height)
    .map((ring) => {
      const clipped = [
        [0, -1, 1],
        [0, WIDTH + 1, -1],
        [1, -1, 1],
        [1, height + 1, -1],
      ].reduce((cutRing, [axis, limit, sign]) => cut(cutRing, axis, limit, sign), ring);
      const drawn = thinned(clipped, 1.5);
      return drawn.length > 2 ? `${pathOf(drawn, whole)}Z` : "";
    })
    .join("");

const bordersPath = (place, height) =>
  linesInFrame(LAND.borders, place, height)
    .map((line) => pathOf(thinned(line, 1.5), whole))
    .join("");

const isWhole = (a, b) => Math.abs(a[0] - b[0]) <= 180;

/**
 * Longitudes cut where the fewest routes cross, and the airports are farthest apart, so routes across
 * the antimeridian are whole.
 */
const unwrapped = (places, routes) => {
  const lngs = [...new Set([...places.values()].map(([lng]) => lng))].sort((a, b) => a - b);
  const cutAt = (at) =>
    new Map([...places].map(([code, [lng, lat]]) => [code, [lng <= at ? lng + 360 : lng, lat]]));
  const cuts = [-Infinity, ...lngs.slice(0, -1)].map((at, i) => {
    const cutPlaces = cutAt(at);
    return {
      places: cutPlaces,
      split: routes.filter(({ ends: [a, b] }) => !isWhole(cutPlaces.get(a), cutPlaces.get(b)))
        .length,
      gap: lngs[i] - (lngs[i - 1] ?? lngs.at(-1) - 360),
    };
  });
  return cuts.sort((a, b) => a.split - b.split || b.gap - a.gap)[0].places;
};

/** A route's line from each end. They differ when its short way leaves one side of the map and enters the other. */
const linesOf = ([a, b]) =>
  isWhole(a, b) ? [routeLine(a, b)] : [routeLine(a, b), routeLine(b, a)];

/** Pixels from longitude and latitude, and the height, for a map that fits these projected points. */
const frame = (points) => {
  const [xs, ys] = [0, 1].map((axis) => points.map((p) => p[axis]));
  const [left, right, top, bottom] = [xs, xs, ys, ys].map((values, i) =>
    values.reduce((a, b) => (i % 2 ? Math.max(a, b) : Math.min(a, b))),
  );
  const scale = Math.min(
    WIDTH / (MIN_DEGREES / 360),
    (WIDTH - 2 * PADDING) / (right - left),
    (MAX_HEIGHT - 2 * PADDING) / (bottom - top),
  );
  const height = Math.round(Math.max(MIN_HEIGHT, (bottom - top) * scale + 2 * PADDING));
  const place = (position) => {
    const [x, y] = project(position);
    return [
      WIDTH / 2 + (x - (left + right) / 2) * scale,
      height / 2 + (y - (top + bottom) / 2) * scale,
    ];
  };
  return { place, height };
};

const overlap = (a, b) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const boxAt = (x, y, width, height) => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - height / 2,
  bottom: y + height / 2,
});

/** A code beside each dot that has room for one, the airports with the most routes first. */
const labels = (dots, count, height) => {
  const boxes = new Map([...dots].map(([code, [x, y]]) => [code, boxAt(x, y, 2 * DOT, 2 * DOT)]));
  const taken = [];
  const side = DOT + LABEL.width / 2;
  const above = DOT + LABEL.height / 2;
  return [...dots]
    .sort(([a], [b]) => count.get(b) - count.get(a) || a.localeCompare(b))
    .flatMap(([code, [x, y]]) => {
      const spot = [
        [x + side, y],
        [x - side, y],
        [x, y - above],
        [x, y + above],
      ].find((at) => {
        const box = boxAt(...at, LABEL.width, LABEL.height);
        return (
          box.left >= 0 &&
          box.right <= WIDTH &&
          box.top >= 0 &&
          box.bottom <= height &&
          !taken.some((other) => overlap(box, other)) &&
          ![...boxes].some(([other, dot]) => other !== code && overlap(box, dot))
        );
      });
      if (!spot) return [];
      taken.push(boxAt(...spot, LABEL.width, LABEL.height));
      return [`<text x="${number(spot[0])}" y="${number(spot[1])}">${escapeHtml(code)}</text>`];
    });
};

/**
 * An SVG of routes, each `{ ends: ["JFK", "LGW"], dashed }`; `coords` has every end's [lng, lat].
 * Dashed is seasonal or charter.
 */
export const mapSvg = (routes, coords, title) => {
  const places = unwrapped(
    new Map(routes.flatMap(({ ends }) => ends.map((c) => [c, coords[c]]))),
    routes,
  );
  const drawn = routes.map(({ ends, dashed }) => ({
    dashed,
    lines: linesOf(ends.map((code) => places.get(code))),
  }));
  const unsplit = drawn.filter(({ lines }) => lines.length === 1).flatMap(({ lines }) => lines[0]);
  const { place, height } = frame([...places.values(), ...unsplit].map(project));
  const arcs = (kind) => {
    const lines = drawn.filter(({ dashed }) => Boolean(dashed) === kind).flatMap((r) => r.lines);
    const path = lines.map((line) => pathOf(thinned(line.map(place), 8))).join("");
    return path && `<path class="route${kind ? " dashed" : ""}" d="${path}"/>`;
  };
  const dots = new Map([...places].map(([code, position]) => [code, place(position)]));
  const count = new Map();
  for (const { ends } of routes) ends.forEach((c) => count.set(c, (count.get(c) ?? 0) + 1));
  const circles = [...dots.values()].map(
    ([x, y]) => `<circle cx="${number(x)}" cy="${number(y)}" r="${DOT}"/>`,
  );
  const [routeCount, airportCount] = [routes.length, places.size];
  return (
    `<svg viewBox="0 0 ${WIDTH} ${height}" role="img"><title>${escapeHtml(title)}</title>` +
    `<desc>${routeCount === 1 ? "1 route" : `${routeCount} routes`} between ${airportCount} airports, listed below the map.</desc>` +
    `<path class="land" d="${landPath(place, height)}"/><path class="border" d="${bordersPath(place, height)}"/>${arcs(false)}${arcs(true)}` +
    `${circles.join("")}${labels(dots, count, height).join("")}</svg>`
  );
};
