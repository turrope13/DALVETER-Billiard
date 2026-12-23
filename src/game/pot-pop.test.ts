import assert from "node:assert/strict";
import test from "node:test";
import { spawnPop, tickPops } from "./pot-pop.ts";

test("spawnPop starts with life 1", () => {
  assert.deepEqual(spawnPop(3, 1.5, -2), { id: 3, x: 1.5, z: -2, life: 1 });
});

test("tickPops subtracts dt * 0.8, drops life <= 0, and does not mutate inputs", () => {
  const a = spawnPop(1, 0, 0);
  const b = spawnPop(2, 4, 5);
  const once = tickPops([a, b], 0.5);
  assert.equal(once.length, 2);
  assert.equal(once[0]!.life, 1 - 0.4);
  assert.equal(once[1]!.life, 1 - 0.4);
  assert.notEqual(once[0], a);
  assert.equal(a.life, 1);
  assert.equal(b.life, 1);

  const dead = tickPops(once, 1);
  assert.deepEqual(dead, []);
});
