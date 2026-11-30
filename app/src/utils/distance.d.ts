import type { Position } from "geojson";

export const EARTH_RADIUS_MILES: number;
export const toRadians: (degrees: number) => number;
export const distanceMiles: (a: Position, b: Position) => number;
