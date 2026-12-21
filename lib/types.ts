import type { FeatureCollection, MultiPolygon, Point } from "geojson";
import type { Grid } from "./grid";

export type LayerKey = "plumes" | "flares" | "no2" | "ch4" | "quakes" | "disposal";
export type Window = 7 | 30 | 90;
/** Plumes are sparse (an instrument has to pass overhead), so they get longer ranges. 0 = all time. */
export type PlumeRange = 90 | 365 | 0;

export type LayerStatus = "ok" | "stale" | "pending";

export interface LayerMeta {
  name: string;
  url: string;
  credit: string;
  status: LayerStatus;
  updated_at?: string | null;
  count?: number;
  error?: string | null;
  unit?: string;
  label?: string;
  period_start?: string;
  period_end?: string;
  p5?: number;
  p50?: number;
  basin_p5?: number;
  basin_p50?: number;
  basin_p95?: number;
  p95?: number;
}

export interface Manifest {
  generated_at: string | null;
  bbox: [number, number, number, number];
  windows: Window[];
  layers: Record<Exclude<LayerKey, "quakes" | "disposal">, LayerMeta> & Partial<Record<"quakes" | "disposal", LayerMeta>> & { hotspots?: LayerMeta & { names?: string[] }; operators?: LayerMeta };
}

export interface PlumeProps {
  id: string;
  ts: number;
  date: string;
  emission: number | null;
  uncertainty: number | null;
  wind: number | null;
  instrument: string;
  sector: string;
  quality: string;
  /** Live wells within the match radius, and the top operators as [name, wells, nearest metres]. */
  wells?: number;
  ops?: OperatorMatch[] | string;
}

export type OperatorMatch = [string, number, number];

export interface FlareProps {
  id: string;
  last_seen: string;
  first_seen: string;
  n7: number;
  n30: number;
  n90: number;
  frp7: number;
  frp30: number;
  frp90: number;
  wells?: number;
  ops?: OperatorMatch[] | string;
}

export interface QuakeProps {
  id: string;
  mag: number;
  date: string;
  year: number;
  depth_km: number | null;
  place: string;
  net: string;
}

export interface HotspotProps {
  rank: number;
  name: string;
  plumes: number;
  flares: number;
  total: number;
  center: [number, number] | string;
  bbox: [number, number, number, number] | string;
}

export interface RadarData {
  manifest: Manifest;
  plumes: FeatureCollection<Point, PlumeProps>;
  flares: FeatureCollection<Point, FlareProps>;
  no2: Grid;
  ch4: Grid;
  hotspots: FeatureCollection<MultiPolygon, HotspotProps>;
}

export interface Place {
  name: string;
  lon: number;
  lat: number;
}
