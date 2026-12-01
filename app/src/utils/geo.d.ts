import type { Position } from "geojson";

export const distanceMiles: (a: Position, b: Position) => number;
export const greatCircle: (a: Position, b: Position, segments: number) => Position[];
export const routeLine: (a: Position, b: Position) => Position[];
