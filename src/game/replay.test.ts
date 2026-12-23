import test from "node:test";
import assert from "node:assert/strict";
import { createBall } from "./physics.ts";
import { frameAt, frameLerp, pushSample, type ReplayTape } from "./replay.ts";

test("records frames only past minStep and seeks the tape ends", () => {
  const cue = createBall(0, -0.5, 0);
  const eight = createBall(8, 0.4, 0.1);
  const balls = [cue, eight];
  const tape: ReplayTape = [];

  pushSample(tape, balls);
  cue.x = 0.6;
  cue.z = -0.3;
  pushSample(tape, balls);
  assert.equal(tape.length, 2);

  cue.x += 0.01;
  eight.z += 0.01;
  pushSample(tape, balls);
  assert.equal(tape.length, 2);

  assert.deepEqual(frameAt(tape, 0), tape[0]);
  assert.deepEqual(frameAt(tape, 1), tape[1]);
});

test("frameLerp midpoint blends x,z and pots if either frame is potted", () => {
  const cue = createBall(0, 0, 0);
  const eight = createBall(8, 1, -1);
  const balls = [cue, eight];
  const tape: ReplayTape = [];

  assert.equal(frameLerp(tape, 0.5), null);

  pushSample(tape, balls);
  cue.x = 2;
  cue.z = 4;
  eight.x = -1;
  eight.z = 1;
  eight.potted = true;
  pushSample(tape, balls);

  assert.deepEqual(frameLerp(tape, 0.5), [
    { id: 0, x: 1, z: 2, potted: false },
    { id: 8, x: 0, z: 0, potted: true },
  ]);
});
