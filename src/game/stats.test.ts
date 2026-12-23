import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyStats, noteShot, type MatchStats } from "./stats.ts";

test("emptyStats starts at zero", () => {
  assert.deepEqual(emptyStats(), { shots: 0, pots: 0, fouls: 0 });
});

test("noteShot counts a clean pot without a foul", () => {
  const start = emptyStats();
  const next = noteShot(start, 2, false);
  assert.deepEqual(next, { shots: 1, pots: 2, fouls: 0 });
  assert.deepEqual(start, { shots: 0, pots: 0, fouls: 0 });
});

test("noteShot counts a foul and does not mutate the input", () => {
  const start: MatchStats = { shots: 3, pots: 4, fouls: 1 };
  const snapshot = { ...start };
  const next = noteShot(start, 0, true);
  assert.deepEqual(next, { shots: 4, pots: 4, fouls: 2 });
  assert.notEqual(next, start);
  assert.deepEqual(start, snapshot);
});

test("noteShot accumulates across shots", () => {
  const after = noteShot(noteShot(emptyStats(), 1, false), 0, true);
  assert.deepEqual(after, { shots: 2, pots: 1, fouls: 1 });
});
