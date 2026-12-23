import test from "node:test";
import assert from "node:assert/strict";
import { createBall } from "./physics.ts";
import { restoreBalls, snapshotBalls } from "./history.ts";

test("restore returns balls to the snapshot and zeros velocity", () => {
  const cue = createBall(0, -0.56, 0.02);
  const object = createBall(8, 0.56, -0.14);
  const balls = [cue, object];
  const snap = snapshotBalls(balls);

  object.x = 1.02;
  object.z = 0.33;
  object.vx = 1.4;
  object.vz = -0.7;
  object.spin = 0.5;
  object.follow = -0.3;
  object.potted = true;

  restoreBalls(balls, snap);

  assert.equal(object.x, 0.56);
  assert.equal(object.z, -0.14);
  assert.equal(object.potted, false);
  assert.equal(object.vx, 0);
  assert.equal(object.vz, 0);
  assert.equal(cue.x, -0.56);
  assert.equal(cue.z, 0.02);
  assert.equal(cue.potted, false);
  assert.equal(cue.vx, 0);
  assert.equal(cue.vz, 0);
});
