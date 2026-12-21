// Run with: npm test
// Checks that the browser decodes grids exactly as the pipeline encodes them
// (pipeline/radar/tropomi.py encode_grid: uint16 LE, rows north -> south, 0 = no data).
import assert from "node:assert/strict";
import fs from "node:fs";
import { decode, valueAt, type Grid } from "./grid.ts";

function encode(rows: (number | null)[][], west: number, north: number, cell: number, lo: number, step: number): Grid {
  const h = rows.length, w = rows[0].length;
  const buf = Buffer.alloc(w * h * 2);
  rows.flat().forEach((v, i) => buf.writeUInt16LE(v === null ? 0 : Math.round((v - lo) / step) + 1, i * 2));
  return { west, south: north - h * cell, north, east: west + w * cell, cell, w, h, lo, step, data: buf.toString("base64") };
}

// 3 x 2 grid, north row first, one missing cell.
const g = encode([[10, 20, null], [30, 40, 50]], -100, 32, 0.5, 10, 0.5);
const vals = decode(g);
assert.equal(vals.length, 6);
assert.deepEqual([...vals].map((v) => (Number.isNaN(v) ? null : v)), [10, 20, null, 30, 40, 50]);

// Cell lookup by coordinates: north row is lat 31.5..32, south row 31..31.5.
assert.equal(valueAt(g, -99.9, 31.9), 10);
assert.equal(valueAt(g, -99.4, 31.9), 20);
assert.equal(valueAt(g, -98.9, 31.9), null); // no data
assert.equal(valueAt(g, -99.1, 31.2), 40);
assert.equal(valueAt(g, -101, 31.5), null); // outside the grid

// The real files the site ships decode to plausible values.
for (const [file, lo, hi] of [["public/data/no2.grid.json", 0, 1000], ["public/data/ch4.grid.json", 1700, 2200]] as const) {
  if (!fs.existsSync(file)) continue;
  const grid = JSON.parse(fs.readFileSync(file, "utf8")) as Grid;
  const v = [...decode(grid)].filter((x) => !Number.isNaN(x));
  assert.ok(v.length > 1000, `${file}: too few cells`);
  assert.ok(v.every((x) => x >= lo && x <= hi), `${file}: value out of range`);
  // Midland sits inside Texas, so it has a value; the Gulf south of Texas doesn't.
  assert.notEqual(valueAt(grid, -102.08, 32.0), null, `${file}: no value at Midland`);
  assert.equal(valueAt(grid, -94, 26), null, `${file}: value in the Gulf`);
}
console.log("grid: all checks passed");
