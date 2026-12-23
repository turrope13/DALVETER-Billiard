import assert from "node:assert/strict";
import test from "node:test";
import { BALL_R, FOOT_X, createBall } from "./physics.ts";
import { judgeNine, lowestUp, rackNine, spotNine } from "./nine.ts";

test("rack has ten unique balls and no overlap", () => {
  const balls = rackNine();
  assert.equal(balls.length, 10);
  const ids = balls.map((b) => b.id).sort((a, b) => a - b);
  assert.deepEqual(ids, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const min = BALL_R * 2 - 0.001;
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i]!;
      const b = balls[j]!;
      const dist = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(dist >= min, `${a.id} and ${b.id} overlap (${dist})`);
    }
  }
});

test("lowestUp is the smallest ball still on the table", () => {
  const balls = rackNine();
  assert.equal(lowestUp(balls), 1);
  balls.find((b) => b.id === 1)!.potted = true;
  balls.find((b) => b.id === 2)!.potted = true;
  assert.equal(lowestUp(balls), 3);
  for (const b of balls) if (b.id >= 1) b.potted = true;
  assert.equal(lowestUp(balls), null);
});

test("spotNine puts a free nine on the foot spot", () => {
  const nine = createBall(9, 0, 0.2);
  nine.potted = true;
  nine.vx = 3;
  nine.vz = -1;
  spotNine([nine, createBall(0, -0.4, 0)]);
  assert.equal(nine.potted, false);
  assert.equal(nine.vx, 0);
  assert.equal(nine.vz, 0);
  assert.equal(nine.x, FOOT_X);
  assert.equal(nine.z, 0);
});

test("legal pot of a non-nine continues", () => {
  const balls = rackNine();
  balls.find((b) => b.id === 1)!.potted = true;
  const v = judgeNine({
    balls,
    firstHit: 1,
    potted: [1],
    cuePotted: false,
    railAfter: false,
  });
  assert.equal(v.foul, false);
  assert.equal(v.win, false);
  assert.equal(v.continueTurn, true);
  assert.equal(v.spotNine, false);
  assert.equal(v.ballInHand, null);
  assert.equal(v.message, "Можно бить ещё");
});

test("hitting a higher ball first is foul", () => {
  const balls = rackNine();
  const v = judgeNine({
    balls,
    firstHit: 5,
    potted: [],
    cuePotted: false,
    railAfter: true,
  });
  assert.equal(v.foul, true);
  assert.equal(v.win, false);
  assert.equal(v.continueTurn, false);
  assert.equal(v.spotNine, false);
  assert.equal(v.ballInHand, "anywhere");
  assert.equal(v.message, "Нужен шар 1");
});

test("legal 9 pot wins", () => {
  const balls = rackNine();
  for (const b of balls) if (b.id >= 1 && b.id <= 8) b.potted = true;
  balls.find((b) => b.id === 9)!.potted = true;
  const v = judgeNine({
    balls,
    firstHit: 9,
    potted: [9],
    cuePotted: false,
    railAfter: false,
  });
  assert.equal(v.foul, false);
  assert.equal(v.win, true);
  assert.equal(v.continueTurn, false);
  assert.equal(v.spotNine, false);
  assert.equal(v.ballInHand, null);
  assert.equal(v.message, "Девятка");
});

test("9 plus cue scratch does not win and spots the nine", () => {
  const balls = rackNine();
  for (const b of balls) if (b.id >= 1 && b.id <= 8) b.potted = true;
  balls.find((b) => b.id === 9)!.potted = true;
  const v = judgeNine({
    balls,
    firstHit: 9,
    potted: [0, 9],
    cuePotted: true,
    railAfter: true,
  });
  assert.equal(v.win, false);
  assert.equal(v.foul, true);
  assert.equal(v.spotNine, true);
  assert.equal(v.continueTurn, false);
  assert.equal(v.ballInHand, "anywhere");
  assert.equal(v.message, "Биток в лузе");
});
