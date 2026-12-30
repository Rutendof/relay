import test from "node:test";
import assert from "node:assert/strict";
import { clock, positionAt, summary, tracks } from "./replay.js";

const parcels = [
  { c: 0, a: 480, d: 900, risk: 0.8, from: [0, 0], to: [2, 2] },
  { c: 0, a: 480, d: 600, risk: 0.1, from: [0, 0], to: [1, 1] },
];

test("clock pads hours and minutes", () => assert.equal(clock(545), "09:05"));

test("an outcome is only counted once the parcel is delivered", () => {
  assert.deepEqual(summary(parcels, 500, 360), { open: 2, watch: 1, done: 0, late: 0, flagged: 0, caught: 0 });
  assert.deepEqual(summary(parcels, 900, 360), { open: 0, watch: 0, done: 2, late: 1, flagged: 1, caught: 1 });
});

test("position is estimated between points and absent outside the shift", () => {
  const [track] = tracks(parcels, 1);
  assert.deepEqual(positionAt(track, 540), [0.5, 0.5]);
  assert.equal(positionAt(track, 100), null);
});
