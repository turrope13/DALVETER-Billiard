import assert from "node:assert/strict";
import test from "node:test";
import { patternFor } from "./haptics.ts";

test("patternFor cue is 16", () => {
  assert.equal(patternFor("cue"), 16);
});

test("patternFor pocket is 22", () => {
  assert.equal(patternFor("pocket"), 22);
});

test("patternFor foul is [14, 40, 18]", () => {
  assert.deepEqual(patternFor("foul"), [14, 40, 18]);
});

test("patternFor win is [20, 30, 20]", () => {
  assert.deepEqual(patternFor("win"), [20, 30, 20]);
});

test("patternFor lose is 30", () => {
  assert.equal(patternFor("lose"), 30);
});
