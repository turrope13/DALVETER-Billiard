import assert from "node:assert/strict";
import test from "node:test";
import { trailOpacity, trailSteps } from "./trail-style.ts";

test("trailSteps is 6 below 1 m/s, 10 below 3, 14 otherwise", () => {
  assert.equal(trailSteps(0), 6);
  assert.equal(trailSteps(0.99), 6);
  assert.equal(trailSteps(1), 10);
  assert.equal(trailSteps(2.99), 10);
  assert.equal(trailSteps(3), 14);
  assert.equal(trailSteps(12), 14);
});

test("trailOpacity is 0.9 for the cue ball and 0.62 for every other id", () => {
  assert.equal(trailOpacity(0), 0.9);
  assert.equal(trailOpacity(1), 0.62);
  assert.equal(trailOpacity(8), 0.62);
});
