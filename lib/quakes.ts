import type { FeatureCollection, Point } from "geojson";
import type { QuakeProps } from "./types";

/** Injection and disposal well locations from the Railroad Commission, as [lon, lat]. */
export interface DisposalData {
  generated: string;
  points: [number, number][];
}

export const QUAKE_WELL_RADIUS_KM = 10;

/** Count wells within `km` of a point (flat-earth distance; fine at this scale). */
export function wellsNear(points: [number, number][], lon: number, lat: number, km = QUAKE_WELL_RADIUS_KM): { count: number; nearestKm: number | null } {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const ky = 110.57;
  const dLat = km / ky;
  const dLon = km / kx;
  let count = 0;
  let best = Infinity;
  for (const [x, y] of points) {
    if (Math.abs(y - lat) > dLat || Math.abs(x - lon) > dLon) continue;
    const d = Math.hypot((x - lon) * kx, (y - lat) * ky);
    if (d <= km) {
      count++;
      if (d < best) best = d;
    }
  }
  return { count, nearestKm: count ? best : null };
}

export function toCollection(d: DisposalData): FeatureCollection<Point> {
  return {
    type: "FeatureCollection",
    features: d.points.map(([lon, lat]) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lon, lat] } })),
  };
}

export function quakeStats(fc: FeatureCollection<Point, QuakeProps> | null): { total: number; m4: number; max: number | null } {
  const fs = fc?.features ?? [];
  let m4 = 0;
  let max: number | null = null;
  for (const f of fs) {
    const m = f.properties.mag;
    if (m >= 4) m4++;
    if (max === null || m > max) max = m;
  }
  return { total: fs.length, m4, max };
}
