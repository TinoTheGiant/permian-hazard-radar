// Shareable map state, kept in the page's query string:
//   ?v=lon,lat,zoom  &l=plumes,flares,no2  &f=30  &p=365  &at=lon,lat  &name=Midland
// Anything missing or malformed falls back to the defaults, so old or hand-edited
// links never break the page.
import type { LayerKey, Place, PlumeRange, Window } from "./types";

export interface View {
  lon: number;
  lat: number;
  zoom: number;
}

export interface ShareState {
  view: View | null;
  layers: Record<LayerKey, boolean> | null;
  window: Window | null;
  plumeRange: PlumeRange | null;
  place: Place | null;
}

const LAYERS: LayerKey[] = ["plumes", "flares", "no2", "ch4", "quakes", "disposal"];
const WINDOWS: Window[] = [7, 30, 90];
const RANGES: PlumeRange[] = [90, 365, 0];
// Texas plus the Permian box, with some slack: reject views that point elsewhere.
const LON: [number, number] = [-110, -90];
const LAT: [number, number] = [24, 38];

const inRange = (v: number, [lo, hi]: [number, number]) => Number.isFinite(v) && v >= lo && v <= hi;

function numbers(raw: string | null, n: number): number[] | null {
  if (!raw) return null;
  const parts = raw.split(",").map(Number);
  return parts.length === n && parts.every(Number.isFinite) ? parts : null;
}

export function parseShare(search: string): ShareState {
  const q = new URLSearchParams(search);
  const v = numbers(q.get("v"), 3);
  const view = v && inRange(v[0], LON) && inRange(v[1], LAT) && v[2] >= 3 && v[2] <= 16 ? { lon: v[0], lat: v[1], zoom: v[2] } : null;

  let layers: ShareState["layers"] = null;
  const l = q.get("l");
  if (l !== null) {
    const on = new Set(l.split(",").filter(Boolean));
    if ([...on].every((k) => (LAYERS as string[]).includes(k))) {
      layers = Object.fromEntries(LAYERS.map((k) => [k, on.has(k)])) as Record<LayerKey, boolean>;
    }
  }

  const f = Number(q.get("f"));
  const p = q.get("p") === null ? NaN : Number(q.get("p"));
  const at = numbers(q.get("at"), 2);
  const place = at && inRange(at[0], LON) && inRange(at[1], LAT) ? { lon: at[0], lat: at[1], name: (q.get("name") || "Shared location").slice(0, 120) } : null;

  return {
    view,
    layers,
    window: (WINDOWS as number[]).includes(f) ? (f as Window) : null,
    plumeRange: (RANGES as number[]).includes(p) ? (p as PlumeRange) : null,
    place,
  };
}

export function buildShare(s: { view: View | null; layers: Record<LayerKey, boolean>; window: Window; plumeRange: PlumeRange; place: Place | null }): string {
  const q = new URLSearchParams();
  if (s.view) q.set("v", `${s.view.lon.toFixed(4)},${s.view.lat.toFixed(4)},${s.view.zoom.toFixed(2)}`);
  q.set("l", LAYERS.filter((k) => s.layers[k]).join(","));
  q.set("f", String(s.window));
  q.set("p", String(s.plumeRange));
  if (s.place) {
    q.set("at", `${s.place.lon.toFixed(5)},${s.place.lat.toFixed(5)}`);
    q.set("name", s.place.name);
  }
  return "?" + q.toString().replace(/%2C/g, ",");
}
