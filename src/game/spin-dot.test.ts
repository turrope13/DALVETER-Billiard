import assert from "node:assert/strict";
import { test } from "node:test";
import { spinOffset } from "./spin-dot.ts";

test("zero input is the origin", () => {
  assert.deepEqual(spinOffset(0, 0), { x: 0, z: 0 });
});

test("side and follow stay inside -1..1", () => {
  assert.deepEqual(spinOffset(2, 4), { x: 0.012, z: -0.012 });
  assert.deepEqual(spinOffset(-3, -5), { x: -0.012, z: 0.012 });
});
