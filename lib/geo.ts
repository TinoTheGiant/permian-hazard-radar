import type { Feature, Polygon } from "geojson";
import type { FlareProps, PlumeProps, PlumeRange, RadarData, Window } from "./types";
import { valueAt } from "./grid";

const R = 6371; // km

/** The Permian Basin box (matches the pipeline BBOX), highlighted on the statewide map. */
export const BASIN: [number, number, number, number] = [-104.2, 30.8, -100.8, 33.4];
/** Texas, for framing the statewide view. */
export const TEXAS: [number, number, number, number] = [-106.65, 25.84, -93.51, 36.5];

export function inBasin(lon: number, lat: number): boolean {
  return lon >= BASIN[0] && lon <= BASIN[2] && lat >= BASIN[1] && lat <= BASIN[3];
}

export function distanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** A circle polygon of radius `km` around a point, good enough for a map ring. */
export function circle(lon: number, lat: number, km: number, steps = 96): Feature<Polygon> {
  const coords: [number, number][] = [];
  const dLat = km / 110.574;
  const dLon = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * 2 * Math.PI;
    coords.push([lon + dLon * Math.cos(t), lat + dLat * Math.sin(t)]);
  }
  return { type: "Feature", geometry: { type: "Polygon", coordinates: [coords] }, properties: {} };
}

export function cutoffTs(days: number, now = Date.now()): number {
  return days > 0 ? Math.floor(now / 1000) - days * 86400 : 0;
}

export function plumeRangeLabel(range: PlumeRange): string {
  return range === 0 ? "all time" : range === 365 ? "the last year" : `the last ${range} days`;
}

export interface NearbySummary {
  radiusKm: number;
  flareSites: number;
  flareNights: number;
  nearestFlareKm: number | null;
  plumes: number;
  nearestPlume: { km: number; props: PlumeProps } | null;
  no2: number | null;
  no2Median: number | null;
  medianLabel: string;
  ch4: number | null;
  ch4Median: number | null;
}

export function summarizeNearby(
  data: RadarData,
  lon: number,
  lat: number,
  window: Window,
  plumeRange: PlumeRange,
  radiusKm = 5,
): NearbySummary {
  const nKey = `n${window}` as keyof FlareProps;
  let flareSites = 0;
  let flareNights = 0;
  let nearestFlareKm: number | null = null;
  for (const f of data.flares.features) {
    const nights = f.properties[nKey] as number;
    if (!nights) continue;
    const [x, y] = f.geometry.coordinates;
    const d = distanceKm(lon, lat, x, y);
    if (nearestFlareKm === null || d < nearestFlareKm) nearestFlareKm = d;
    if (d <= radiusKm) {
      flareSites++;
      flareNights += nights;
    }
  }

  const cutoff = cutoffTs(plumeRange);
  let plumes = 0;
  let nearestPlume: NearbySummary["nearestPlume"] = null;
  for (const p of data.plumes.features) {
    const [x, y] = p.geometry.coordinates;
    const d = distanceKm(lon, lat, x, y);
    // the nearest plume is all-time; the count is for the chosen window
    if (!nearestPlume || d < nearestPlume.km) nearestPlume = { km: d, props: p.properties };
    if (d <= radiusKm && p.properties.ts >= cutoff) plumes++;
  }

  return {
    radiusKm,
    flareSites,
    flareNights,
    nearestFlareKm,
    plumes,
    nearestPlume,
    no2: valueAt(data.no2, lon, lat),
    no2Median: data.manifest.layers.no2?.p50 ?? null,
    medianLabel: "the Texas median",
    ch4: valueAt(data.ch4, lon, lat),
    ch4Median: data.manifest.layers.ch4?.p50 ?? null,
  };
}

export function fmtKm(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

export function fmtRelative(iso: string | null | undefined): string {
  if (!iso) return "never";
  const diff = Date.now() - new Date(iso).getTime();
  const h = Math.round(diff / 3_600_000);
  if (h < 1) return "just now";
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
