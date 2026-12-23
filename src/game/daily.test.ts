import assert from "node:assert/strict";
import test from "node:test";
import { dailyBalls, dailyGoal } from "./daily.ts";
import { createBall } from "./physics.ts";

test("dailyBalls is deterministic, has seven unique ids, and changes with the date", () => {
  const a = dailyBalls("2026-12-23");
  const b = dailyBalls("2026-12-23");
  assert.deepEqual(a, b);
  assert.equal(a.length, 7);
  assert.equal(new Set(a.map((ball) => ball.id)).size, a.length);

  const other = dailyBalls("2026-12-24");
  const xs = (balls: typeof a) => balls.filter((ball) => ball.id >= 1 && ball.id <= 6).map((ball) => ball.x);
  assert.ok(xs(a).some((x, i) => x !== xs(other)[i]));
});

test("dailyGoal is true when every object ball 1..6 is potted", () => {
  const balls = [createBall(0, 0, 0)];
  for (let id = 1; id <= 6; id++) {
    const ball = createBall(id, id * 0.1, 0);
    ball.potted = true;
    balls.push(ball);
  }
  assert.equal(dailyGoal(balls), true);
});
