import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BALL_R, TABLE_L, TABLE_W, canPlace, createBall, makeTrack, moving,
  rackBalls, step, strike, type Ball,
} from "./physics.ts";
import { rackNine } from "./nine.ts";

// Neutral-only translational energy proxy (sum of squared linear speeds for
// equal-mass balls). Cue side/follow spin are intentionally excluded: the
// production model may exchange their energy with linear motion.
const DT = 1 / 240;
const MAX_TICKS = 12 * 240;
const SEED = 0x5ca1ab1e;
const SEPARATION = 2 * BALL_R;
const REST_POSITION_TOLERANCE = 1e-6; // metres; not a claim of exact zero overlap.

function random(seed: number) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}

function fixture(index: number) {
  const rand = random((SEED + index * 0x9e3779b9) >>> 0);
  let balls: Ball[], angle: number, power: number;
  if (index < 40) {
    // rackBalls takes randomness from Math.random. Restore it even on failure;
    // these cases run synchronously in this test file.
    const old = Math.random;
    try {
      Math.random = rand;
      balls = rackBalls();
    } finally { Math.random = old; }
    balls[0]!.z = (rand() - .5) * .24;
    angle = (rand() - .5) * .05;
    power = .45 + rand() * .55;
  } else if (index < 80) {
    balls = rackNine();
    balls[0]!.z = (rand() - .5) * .16;
    angle = (rand() - .5) * .045;
    power = .4 + rand() * .6;
  } else {
    balls = [];
    const count = 3 + Math.floor(rand() * 12);
    for (let id = 0; id < count; id++) {
      let ball: Ball | undefined;
      for (let n = 0; n < 2000; n++) {
        const x = (rand() - .5) * (TABLE_L - .17);
        const z = (rand() - .5) * (TABLE_W - .17);
        // canPlace's cue-specific semantics ignore ID 0, so arbitrary
        // new object positions must independently check against every ball.
        if (canPlace(balls, x, z, false) &&
            balls.every(other => Math.hypot(other.x - x, other.z - z) >= SEPARATION + .002)) {
          ball = createBall(id, x, z);
          break;
        }
      }
      assert.ok(ball, "bounded fixture construction failed");
      balls.push(ball);
    }
    const cue = balls[0]!;
    const target = balls[1 + Math.floor(rand() * (balls.length - 1))]!;
    angle = Math.atan2(target.z - cue.z, target.x - cue.x) + (rand() - .5) * .10;
    power = .08 + .92 * rand();
  }
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      assert.ok(Math.hypot(balls[i]!.x - balls[j]!.x, balls[i]!.z - balls[j]!.z) >= SEPARATION - 1e-10,
        "initial fixture overlap");
    }
  }
  return { balls, angle, power };
}

function energy(balls: Ball[]) {
  return balls.reduce((total, b) => total + (b.potted ? 0 : b.vx * b.vx + b.vz * b.vz), 0);
}

function exercise(index: number) {
  const { balls, angle, power } = fixture(index);
  const originalIds = balls.map(b => b.id);
  const cue = balls.find(b => b.id === 0)!;
  const shot = makeTrack();
  strike(cue, angle, power, 0, 0);
  let previous = energy(balls), settled = false;
  for (let i = 0; i < MAX_TICKS; i++) {
    settled = step(balls, DT, shot);
    const current = energy(balls);
    const label = `fixture ${index}, tick ${i + 1}`;
    assert.ok(current <= previous + 1e-10 + previous * 1e-10,
      `neutral energy increased: ${label}: ${previous} → ${current}`);
    assert.deepEqual(balls.map(b => b.id), originalIds, `ball identity changed: ${label}`);
    const potted = new Set(shot.potted);
    assert.equal(potted.size, shot.potted.length, `duplicate pot ledger: ${label}`);
    assert.ok([...potted].every(id => originalIds.includes(id)), `unknown pot identity: ${label}`);
    assert.equal(shot.cuePotted, potted.has(0), `scratch ledger: ${label}`);
    for (const ball of balls) {
      assert.ok([ball.x, ball.z, ball.vx, ball.vz, ball.spin, ball.follow].every(Number.isFinite),
        `nonfinite ball ${ball.id}: ${label}`);
      assert.equal(ball.potted, potted.has(ball.id), `pot flag disagrees: ${label}`);
      assert.equal(ball.spin, 0, `unexpected side spin: ${label}`);
      assert.equal(ball.follow, 0, `unexpected follow: ${label}`);
      if (ball.potted) {
        assert.equal(ball.vx, 0, `potted ball vx: ${label}`);
        assert.equal(ball.vz, 0, `potted ball vz: ${label}`);
      }
    }
    previous = current;
    if (settled) break;
  }
  assert.ok(settled, `bounded neutral fixture did not settle: ${index}`);
  assert.equal(moving(balls), false, "sleep flag disagrees with live motion");

  // A quiet fixed-step board must not spontaneously move, add pot/rail
  // events, or shift appreciably. Gameplay normally stops stepping at sleep;
  // this guards that solver contract without asserting all pair separations.
  const positions = balls.map(b => ({ x: b.x, z: b.z, potted: b.potted }));
  const predicted = JSON.stringify(shot);
  for (let stepNo = 0; stepNo < 24; stepNo++) {
    assert.equal(step(balls, DT, shot), true, "settled board woke spontaneously");
    assert.equal(moving(balls), false, "settled board acquired velocity");
    assert.equal(JSON.stringify(shot), predicted, "settled board mutated ledger");
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i]!, p = positions[i]!;
      assert.equal(b.potted, p.potted);
      assert.ok(Math.hypot(b.x - p.x, b.z - p.z) <= REST_POSITION_TOLERANCE,
        `quiet board drifted in fixture ${index}, ball ${b.id}`);
    }
  }
  return { contacted: shot.firstHit !== null, rail: shot.railAfter || shot.cushion > 0, pots: shot.potted.length };
}

const groups = [
  ["eight break", 0, 8],
  ["nine break", 40, 8],
  ["spaced legal board", 80, 16],
] as const;

for (const [label, start, count] of groups) {
  test(`neutral fixed-step invariants and quiet settlement: ${label}`, () => {
    let contacts = 0, rails = 0, pots = 0;
    for (let i = start; i < start + count; i++) {
      const result = exercise(i);
      contacts += Number(result.contacted);
      rails += Number(result.rail);
      pots += result.pots;
    }
    // Positive controls: don't let a fixture change silently turn the
    // property sweep into a vacuous stationary/no-collision test.
    assert.ok(contacts > 0, "no collision observed");
    assert.ok(rails > 0, "no rail event observed");
    assert.ok(pots > 0, "no pot observed");
  });
}
