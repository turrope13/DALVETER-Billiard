import assert from "node:assert/strict";
import test from "node:test";
import { pixelRatioCap, qualityFor, shadowMapSize } from "./quality.ts";

test("390px phone is low", () => {
  assert.equal(qualityFor(390, 8), "low");
  assert.equal(shadowMapSize("low"), 512);
});

test("1280px desktop with 8 cores is high", () => {
  assert.equal(qualityFor(1280, 8), "high");
  assert.equal(shadowMapSize("high"), 1024);
});

test("pixel ratio caps", () => {
  assert.equal(pixelRatioCap("low", 2), 1.25);
  assert.equal(pixelRatioCap("low", 1), 1);
  assert.equal(pixelRatioCap("high", 3), 1.75);
  assert.equal(pixelRatioCap("high", 1.5), 1.5);
});
