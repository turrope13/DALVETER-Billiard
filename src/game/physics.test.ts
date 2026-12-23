import assert from "node:assert/strict";
import test from "node:test";
import {
  BALL_R,
  TABLE_L,
  TABLE_W,
  canPlace,
  createBall,
  makeTrack,
  rackBalls,
  step,
  strike,
} from "./physics.ts";

test("head-on collision transfers velocity", () => {
  const a = createBall(0, 0, 0);
  const b = createBall(1, BALL_R * 2 + 0.02, 0);
  a.vx = 2;
  const shot = makeTrack();
  for (let i = 0; i < 40; i++) step([a, b], 1 / 240, shot);
  assert.ok(b.vx > 1.2, `object should leave fast, got ${b.vx}`);
  assert.ok(a.vx < 0.6, `cue should slow, got ${a.vx}`);
  assert.equal(shot.firstHit, 1);
});

test("cushion reflects a ball", () => {
  const a = createBall(0, 0, 0);
  a.vx = 3;
  const shot = makeTrack();
  for (let i = 0; i < 400; i++) step([a], 1 / 240, shot);
  assert.ok(a.x < TABLE_L / 2, "stays on table");
  assert.ok(shot.cushion > 0, "hit a cushion");
});

test("side rail does not swallow a resting ball", () => {
  const a = createBall(1, 0, -(TABLE_W / 2 - BALL_R));
  const shot = makeTrack();
  step([a], 1 / 240, shot);
  assert.equal(a.potted, false);
});

test("side pocket takes a ball that enters the mouth", () => {
  const a = createBall(1, 0, -(TABLE_W / 2 - BALL_R * 0.1));
  a.vz = -1.2;
  const shot = makeTrack();
  let potted = false;
  for (let i = 0; i < 80; i++) {
    step([a], 1 / 240, shot);
    if (a.potted) potted = true;
  }
  assert.equal(potted, true);
});

test("rack is tight and legal", () => {
  const balls = rackBalls();
  assert.equal(balls.length, 16);
  const eight = balls.find((b) => b.id === 8)!;
  assert.ok(eight.x > 0.5);
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const dx = balls[i]!.x - balls[j]!.x;
      const dz = balls[i]!.z - balls[j]!.z;
      assert.ok(dx * dx + dz * dz >= (BALL_R * 2 - 0.0001) ** 2);
    }
  }
  assert.equal(canPlace(balls, balls[0]!.x, balls[0]!.z, true), true);
});

test("a full break does not explode", () => {
  const balls = rackBalls();
  const cue = balls[0]!;
  strike(cue, 0.01, 0.85, 0, 0);
  const shot = makeTrack();
  for (let i = 0; i < 240 * 8; i++) {
    const sleep = step(balls, 1 / 240, shot);
    for (const b of balls) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.z));
      if (!b.potted) {
        assert.ok(Math.abs(b.x) < TABLE_L, `${b.id} x ${b.x}`);
        assert.ok(Math.abs(b.z) < TABLE_W, `${b.id} z ${b.z}`);
      }
    }
    if (sleep) break;
  }
  assert.ok(shot.firstHit !== null, "break contacts the rack");
});

test("a firm straight rail keeps its pace", () => {
  const a = createBall(1, TABLE_L / 2 - BALL_R - 0.01, 0);
  a.vx = 3;
  const shot = makeTrack();
  for (let i = 0; i < 30; i++) step([a], 1 / 240, shot);
  assert.ok(a.vx < -1.8, `rebound too dead ${a.vx}`);
  assert.ok(Math.abs(a.vz) < 0.2, `picked up side speed ${a.vz}`);
});

test("a stun bank leaves near the mirror angle", () => {
  const a = createBall(1, TABLE_L / 2 - BALL_R - 0.02, 0);
  a.vx = 2;
  a.vz = 2;
  const shot = makeTrack();
  for (let i = 0; i < 40; i++) step([a], 1 / 240, shot);
  assert.ok(a.vx < 0, "should have left the rail");
  const incoming = Math.atan2(2, 2);
  const outgoing = Math.atan2(Math.abs(a.vz), Math.abs(a.vx));
  assert.ok(Math.abs(outgoing - incoming) < 0.12, `angle ${outgoing} vs ${incoming}`);
});

test("side english opens the rail", () => {
  function leave(spin: number) {
    const a = createBall(0, TABLE_L / 2 - BALL_R - 0.02, 0);
    a.vx = 2;
    a.vz = 2;
    a.spin = spin;
    const shot = makeTrack();
    for (let i = 0; i < 40; i++) step([a], 1 / 240, shot);
    return Math.atan2(a.vz, Math.abs(a.vx));
  }
  const plain = leave(0);
  const withEnglish = leave(1);
  assert.ok(withEnglish > plain + 0.08, `english ${withEnglish} plain ${plain}`);
});

test("a dying kiss does not spring off the cushion", () => {
  const a = createBall(1, TABLE_L / 2 - BALL_R - 0.002, 0);
  a.vx = 0.08;
  const shot = makeTrack();
  for (let i = 0; i < 80; i++) step([a], 1 / 240, shot);
  assert.ok(a.vx <= 0.02, `sprang back at ${a.vx}`);
  assert.ok(a.x <= TABLE_L / 2 - BALL_R + 0.001);
});

test("isolated cue english throw preserves lateral momentum regardless of ball order", () => {
  function firstHit(reverse: boolean, spin: number) {
    const cue = createBall(0, 0, 0);
    const object = createBall(1, BALL_R * 2 + 0.003, 0);
    cue.vx = 2;
    cue.spin = spin;
    const shot = makeTrack();
    step(reverse ? [object, cue] : [cue, object], 1 / 240, shot);
    assert.equal(shot.firstHit, 1);
    assert.equal(shot.cushion, 0);
    assert.deepEqual(shot.potted, []);
    return { cue, object };
  }
  const plain = firstHit(false, 0);
  assert.equal(plain.cue.vz, 0);
  assert.equal(plain.object.vz, 0);
  for (const spin of [-1, 1]) {
    const forward = firstHit(false, spin);
    const reverse = firstHit(true, spin);
    for (const { cue, object } of [forward, reverse]) {
      assert.ok(spin * object.vz > 0.001, "throw follows cue-relative side-spin convention");
      assert.ok(Math.abs(cue.vz + object.vz) < 1e-12, "equal-mass pair conserves lateral momentum");
      assert.ok(Math.abs(cue.vx - plain.cue.vx) < 1e-12, "no normal cue impulse from side spin");
      assert.ok(Math.abs(object.vx - plain.object.vx) < 1e-12, "no normal object impulse from side spin");
    }
    assert.ok(Math.abs(forward.object.vz - reverse.object.vz) < 1e-12, "same throw for either array order");
    assert.ok(Math.abs(forward.cue.vz - reverse.cue.vz) < 1e-12, "same recoil for either array order");
  }
});
