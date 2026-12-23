import assert from "node:assert/strict";
import test from "node:test";
import { comebackAvailable, refundStake } from "./comeback.ts";

test("comebackAvailable is true only when lost, stake was on, and not already used", () => {
  assert.equal(comebackAvailable(true, true, false), true);
});

test("comebackAvailable is false on a win", () => {
  assert.equal(comebackAvailable(false, true, false), false);
});

test("refundStake returns coins plus stake and is never negative", () => {
  assert.equal(refundStake(10, 5), 15);
  assert.equal(refundStake(-20, 5), 0);
});
