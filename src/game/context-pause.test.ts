import test from "node:test";
import assert from "node:assert/strict";
import { GraphicsPause, pauseDecision } from "./context-pause.ts";

test("loss and restored signal do not resume until explicit request", () => {
  const gate = new GraphicsPause();
  assert.equal(gate.running, true);
  assert.equal(gate.lost(), true);
  assert.equal(gate.running, false);
  assert.equal(gate.lost(), false);
  assert.equal(gate.resume(), false);
  assert.equal(gate.nativeRestored(), true);
  assert.equal(gate.state, "restore-ready");
  assert.equal(gate.running, false);
  assert.equal(gate.resume(), true);
  assert.equal(gate.running, true);
});

test("repeated loss before user resume keeps the game paused without second invalidation", () => {
  const gate = new GraphicsPause();
  assert.equal(gate.lost(), true);
  gate.nativeRestored();
  assert.equal(gate.lost(), false);
  assert.equal(gate.state, "lost");
  assert.equal(gate.resume(), false);
  gate.nativeRestored();
  assert.equal(gate.resume(), true);
  assert.equal(gate.lost(), true);
});

test("uncommitted stroke is discarded, with the original turn preserved", () => {
  assert.deepEqual(pauseDecision("stroke", true), { phase: "aim", discardStroke: true, cancelRival: false });
  assert.deepEqual(pauseDecision("stroke", false), { phase: "ai", discardStroke: true, cancelRival: true });
});

test("active shot and replay phase are not reset, pending rival is canceled only before strike", () => {
  assert.deepEqual(pauseDecision("shot", false), { phase: "shot", discardStroke: false, cancelRival: false });
  assert.deepEqual(pauseDecision("replay", true), { phase: "replay", discardStroke: false, cancelRival: false });
  assert.deepEqual(pauseDecision("ai", false), { phase: "ai", discardStroke: false, cancelRival: true });
});
