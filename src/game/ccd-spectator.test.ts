import assert from "node:assert/strict";
import test from "node:test";
import {
  BALL_R, TABLE_L, TABLE_W, aimCast, canPlace, createBall, makeTrack, step, strike, type Ball,
} from "./physics.ts";

const dt = 1 / 240;
const diameter = 2 * BALL_R;

function settleObject(x: number, z: number, dx: number, dz: number) {
  const cue = createBall(0, x, z), object = createBall(2, x + .11 * dx, z + .11 * dz);
  const balls = [cue, object], shot = makeTrack();
  assert.ok(canPlace(balls, x, z, false));
  strike(cue, Math.atan2(dz, dx), 0, 0, 0);
  for (let i = 0; i < 2400; i++) {
    if (step(balls, dt, shot)) {
      assert.equal(shot.firstHit, 2);
      assert.deepEqual(shot.potted, []);
      return { object, shot };
    }
  }
  assert.fail("setup shot did not settle");
}

function restingAtRail(dx: number, dz: number): Ball {
  const free = settleObject(0, 0, dx, dz);
  assert.equal(free.shot.cushion, 0);
  const rail = (dx ? TABLE_L : TABLE_W) / 2 - BALL_R;
  // Translate the same real shot until its final few tenths of a millimetre meet the rail.
  const shift = rail - dx * free.object.x - dz * free.object.z + .0003;
  const { object, shot } = settleObject(dx * shift + Math.abs(dz) * .24, dz * shift + Math.abs(dx) * .21, dx, dz);
  assert.ok(shot.cushion > 0);
  assert.equal(dx * object.x + dz * object.z, rail);
  assert.equal(Math.hypot(object.vx, object.vz), 0);
  return object;
}

function sweep(targetZ: number, spectator?: Ball, permutation = [0, 1]) {
  const cue = createBall(0, -.02325, 0), target = createBall(1, .011625, targetZ);
  const byId = spectator ? [cue, target, { ...spectator }] : [cue, target];
  const balls = permutation.map(id => byId[id]!);
  const shot = makeTrack();
  assert.ok(canPlace(balls, cue.x, cue.z, false));
  const guide = aimCast(balls, cue.x, cue.z, 0, 0);
  strike(cue, 0, 1, 0, 0);
  for (let i = 0; i < 3; i++) step(balls, dt, shot);
  if (spectator) assert.deepEqual(byId[2], spectator);
  return { cue, target, shot, guide };
}

const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 1, 0], [2, 0, 1]];
for (const [label, dx, dz] of [["east", 1, 0], ["west", -1, 0], ["north", 0, 1], ["south", 0, -1]] as const) {
  test("a settled spectator on the " + label + " rail cannot change an isolated grazing shot", () => {
    const spectator = restingAtRail(dx, dz);
    for (const z of [diameter - .00065, diameter, diameter + .00015]) {
      const expected = sweep(z);
      assert.equal(expected.shot.firstHit, z < diameter ? 1 : null);
      assert.equal(expected.guide.kind, z < diameter ? "ball" : "rail");
      for (const order of orders) assert.deepEqual(sweep(z, spectator, order), expected);
    }
  });
}

test("a real concurrent cushion rebound and corner pot are not suppressed", () => {
  for (const kind of ["rebound", "pot"] as const) {
    const cue = createBall(0, -.02325, 0), target = createBall(1, .011625, diameter - .00065);
    const shot = makeTrack(), balls = [cue, target];
    strike(cue, 0, 1, 0, 0);
    step(balls, dt, shot);
    const edge = createBall(2, TABLE_L / 2 - BALL_R, kind === "rebound" ? .2 : TABLE_W / 2 - BALL_R);
    edge.vx = kind === "rebound" ? 1 : 0;
    balls.push(edge);
    step(balls, dt, shot);
    if (kind === "rebound") {
      assert.ok(edge.vx < 0 && shot.cushion > 0);
      assert.deepEqual(shot.potted, []);
    } else {
      assert.ok(edge.potted);
      assert.deepEqual(shot.potted, [2]);
    }
  }
});
