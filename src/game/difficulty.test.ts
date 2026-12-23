import test from "node:test";
import assert from "node:assert/strict";
import { shapeShot } from "./difficulty.ts";

const plan = {
  angle: 1.2,
  power: 0.8,
  place: { x: 3, z: -4 },
};

test("soft lowers power and offsets angle with rng 0 and 1", () => {
  const soft0 = shapeShot(plan, "soft", () => 0);
  const soft1 = shapeShot(plan, "soft", () => 1);

  assert.ok(soft0.power < plan.power);
  assert.ok(soft1.power < plan.power);
  assert.ok(soft0.power >= 0.18 && soft0.power <= 0.62);
  assert.equal(soft0.angle, plan.angle + (0 - 0.5) * 0.18);
  assert.equal(soft1.angle, plan.angle + (1 - 0.5) * 0.18);
  assert.equal(soft0.place, plan.place);
  assert.equal(soft1.place, plan.place);
});

test("sharp power is higher or equal and at most 0.9", () => {
  const sharp0 = shapeShot(plan, "sharp", () => 0);
  const sharp1 = shapeShot(plan, "sharp", () => 1);

  assert.ok(sharp0.power >= plan.power);
  assert.ok(sharp1.power >= plan.power);
  assert.ok(sharp0.power <= 0.9);
  assert.ok(sharp1.power <= 0.9);
  assert.equal(sharp0.angle, plan.angle + (0 - 0.5) * 0.012);
  assert.equal(sharp1.angle, plan.angle + (1 - 0.5) * 0.012);
  assert.equal(sharp0.place, plan.place);
  assert.equal(sharp1.place, plan.place);
});

test("club angle is unchanged", () => {
  const club0 = shapeShot(plan, "club", () => 0);
  const club1 = shapeShot(plan, "club", () => 1);

  assert.equal(club0.angle, plan.angle);
  assert.equal(club1.angle, plan.angle);
  assert.equal(club0.power, plan.power);
  assert.equal(club1.power, plan.power);
  assert.equal(club0.place, plan.place);
  assert.notEqual(club0, plan);
  assert.notEqual(club1, plan);
});
