/** Compact statewide air grids written by the pipeline (see pipeline/radar/tropomi.py encode_grid). */
export interface Grid {
  west: number;
  south: number;
  north: number;
  east: number;
  cell: number;
  w: number;
  h: number;
  lo: number;
  step: number;
  data: string; // base64 uint16 LE, rows north -> south, 0 = no data
  values?: Float32Array; // decoded lazily, NaN = no data
}

export const EMPTY_GRID: Grid = { west: 0, south: 0, north: 0, east: 0, cell: 1, w: 0, h: 0, lo: 0, step: 1, data: "" };

export function decode(grid: Grid): Float32Array {
  if (grid.values) return grid.values;
  const bin = atob(grid.data);
  const out = new Float32Array(grid.w * grid.h);
  for (let i = 0; i < out.length; i++) {
    const q = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    out[i] = q === 0 ? NaN : grid.lo + (q - 1) * grid.step;
  }
  grid.values = out;
  return out;
}

export function valueAt(grid: Grid, lon: number, lat: number): number | null {
  if (!grid.w || lon < grid.west || lon >= grid.east || lat < grid.south || lat >= grid.north) return null;
  const c = Math.floor((lon - grid.west) / grid.cell);
  const r = Math.floor((grid.north - lat) / grid.cell);
  const v = decode(grid)[r * grid.w + c];
  return Number.isNaN(v) ? null : v;
}

type RGBA = [number, number, number, number];

function mercY(lat: number): number {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
}
function latOf(y: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}

/**
 * Paint the grid into a PNG data URL laid out in Web Mercator rows, so MapLibre's
 * image source (which stretches linearly between its corners) puts every cell in place.
 */
export function paint(grid: Grid, lo: number, hi: number, stops: RGBA[], scale = 2): { url: string; coordinates: [[number, number], [number, number], [number, number], [number, number]] } | null {
  if (!grid.w || typeof document === "undefined") return null;
  const vals = decode(grid);
  const W = grid.w;
  const yTop = mercY(grid.north);
  const yBot = mercY(grid.south);
  const H = Math.round(grid.h * scale);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(W, H);
  const span = hi - lo || 1;
  for (let y = 0; y < H; y++) {
    const lat = latOf(yTop + ((y + 0.5) / H) * (yBot - yTop));
    const r = Math.min(grid.h - 1, Math.max(0, Math.floor((grid.north - lat) / grid.cell)));
    for (let x = 0; x < W; x++) {
      const v = vals[r * W + x];
      const o = (y * W + x) * 4;
      if (Number.isNaN(v)) continue;
      const t = Math.min(1, Math.max(0, (v - lo) / span)) * (stops.length - 1);
      const i = Math.min(stops.length - 2, Math.floor(t));
      const f = t - i;
      const a = stops[i], b = stops[i + 1];
      img.data[o] = a[0] + (b[0] - a[0]) * f;
      img.data[o + 1] = a[1] + (b[1] - a[1]) * f;
      img.data[o + 2] = a[2] + (b[2] - a[2]) * f;
      img.data[o + 3] = (a[3] + (b[3] - a[3]) * f) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return {
    url: canvas.toDataURL("image/png"),
    coordinates: [
      [grid.west, grid.north],
      [grid.east, grid.north],
      [grid.east, grid.south],
      [grid.west, grid.south],
    ],
  };
}
