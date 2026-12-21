// Run with: node --experimental-strip-types lib/share.test.ts
import assert from "node:assert/strict";
import { buildShare, parseShare } from "./share.ts";

const state = {
  view: { lon: -102.0779, lat: 31.9973, zoom: 9.5 },
  layers: { plumes: true, flares: false, no2: true, ch4: false, quakes: true, disposal: false },
  window: 7 as const,
  plumeRange: 0 as const,
  place: { name: "Midland, TX", lon: -102.07791, lat: 31.99735 },
};
const back = parseShare(buildShare(state));
assert.deepEqual(back.layers, state.layers);
assert.equal(back.window, 7);
assert.equal(back.plumeRange, 0);
assert.deepEqual(back.view, state.view);
assert.equal(back.place?.name, "Midland, TX");

// Junk and out-of-area values fall back to defaults instead of breaking the page.
const junk = parseShare("?v=0,0,9&l=plumes,bogus&f=12&p=abc&at=2,48");
assert.equal(junk.view, null);
assert.equal(junk.layers, null);
assert.equal(junk.window, null);
assert.equal(junk.plumeRange, null);
assert.equal(junk.place, null);

// No parameters at all: nothing to restore.
assert.deepEqual(parseShare(""), { view: null, layers: null, window: null, plumeRange: null, place: null });
// All layers off is a valid choice.
assert.deepEqual(parseShare("?l=").layers, { plumes: false, flares: false, no2: false, ch4: false, quakes: false, disposal: false });
console.log("share: all checks passed");
