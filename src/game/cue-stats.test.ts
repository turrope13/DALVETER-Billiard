import assert from "node:assert/strict";
import { test } from "node:test";
import { applyCue } from "./cue-stats.ts";

const base = { angle: 0.4, power: 0.5, spin: 0, follow: 0 };

test("rng 0.5 leaves angle unchanged", () => {
  const shot = { ...base, angle: 1.25 };
  const out = applyCue(shot, "brass", () => 0.5);
  assert.equal(out.angle, shot.angle);
});

test("ebony english makes spin 0.5 become 0.725", () => {
  const out = applyCue({ ...base, spin: 0.5 }, "ebony", () => 0.5);
  assert.equal(out.spin, 0.725);
});

test("ivory power 1 stays 1", () => {
  const out = applyCue({ ...base, power: 1 }, "ivory", () => 0.5);
  assert.equal(out.power, 1);
});

test("ash miss with rng 1 adds +0.016 to angle", () => {
  const shot = { ...base, angle: 0.3 };
  const out = applyCue(shot, "ash", () => 1);
  assert.equal(out.angle, shot.angle + 0.016);
});
