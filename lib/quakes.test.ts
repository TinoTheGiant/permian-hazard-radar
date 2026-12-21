import assert from "node:assert/strict";
import { test } from "node:test";
import { quakeStats, toCollection, wellsNear } from "./quakes.ts";

test("wellsNear counts only wells inside the radius and finds the nearest", () => {
  const pts: [number, number][] = [
    [-103.5, 31.5],
    [-103.55, 31.5], // ~4.7 km west
    [-103.7, 31.5], // ~19 km west
    [-103.5, 31.58], // ~8.8 km north
  ];
  const r = wellsNear(pts, -103.5, 31.5, 10);
  assert.equal(r.count, 3);
  assert.equal(r.nearestKm, 0);
  assert.deepEqual(wellsNear(pts, -100, 30, 10), { count: 0, nearestKm: null });
});

test("toCollection and quakeStats", () => {
  assert.equal(toCollection({ generated: "x", points: [[1, 2]] }).features[0].geometry.coordinates[1], 2);
  const fc = {
    type: "FeatureCollection" as const,
    features: [3.1, 4.5, 2.2].map((mag) => ({
      type: "Feature" as const,
      properties: { id: String(mag), mag, date: "2024-01-01", year: 2024, depth_km: 5, place: "", net: "tx" },
      geometry: { type: "Point" as const, coordinates: [0, 0] },
    })),
  };
  assert.deepEqual(quakeStats(fc), { total: 3, m4: 1, max: 4.5 });
  assert.deepEqual(quakeStats(null), { total: 0, m4: 0, max: null });
});
