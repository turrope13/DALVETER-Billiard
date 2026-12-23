import test from "node:test";
import assert from "node:assert/strict";
import { BALL_R, TABLE_L, TABLE_W, canPlace, createBall, makeTrack, step } from "./physics.ts";

const dt = 1 / 240;
const xRail = TABLE_L / 2 - BALL_R, zRail = TABLE_W / 2 - BALL_R;
const cx = TABLE_L / 2 - .018, cz = TABLE_W / 2 - .018;
function roll(x: number, z: number, vx: number, vz: number) {
  const b = createBall(0, x, z), track = makeTrack();
  assert.ok(canPlace([b], x, z, false), "fixture starts at a legal placement");
  b.vx = vx; b.vz = vz;
  for (let tick = 1; tick <= 2400; tick++) {
    const asleep = step([b], dt, track);
    if (b.potted) {
      const realCorner = Math.hypot(Math.abs(b.x) - cx, Math.abs(b.z) - cz) < .066;
      const realSide = Math.abs(b.x) < .064 && Math.abs(b.z) > TABLE_W / 2 - BALL_R * .28;
      assert.ok(realCorner || realSide, "pot outside the actual capture geometry");
    } else {
      assert.ok(Math.abs(b.x) <= TABLE_L / 2 && Math.abs(b.z) <= TABLE_W / 2, "unscored ball escaped the table footprint");
    }
    if (asleep || b.potted || track.cushion > 0) return { b, track, asleep, tick };
  }
  throw new Error("no rail, pocket or rest event within ten simulated seconds");
}
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  test(`slow off-center direct corner pot retained (${sx},${sz})`, () => {
    const theta = 2 * Math.PI / 180;
    const { b, track } = roll(sx * .9843415680433711, sz * .47285165663945866,
      sx * .6 * Math.cos(theta), sz * .6 * Math.sin(theta));
    assert.ok(b.potted); assert.equal(track.cushion, 0); assert.ok(track.cuePotted);
    assert.deepEqual(track.potted, [0]);
  });
}
test("side approach with insufficient range cannot leave a sleeping ball beyond the cushion", () => {
  for (const sz of [-1, 1]) {
    const { b, track, asleep } = roll(0, sz * .50, 0, sz * .24);
    assert.ok(asleep); assert.ok(!b.potted); assert.equal(track.cuePotted, false);
    assert.ok(Math.abs(b.z) <= zRail); assert.ok(Math.abs(b.x) <= xRail);
  }
});

test("off-center corner approach that runs out of speed settles inside the cushion without a score", () => {
  const a = 2 * Math.PI / 180;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const { b, track, asleep } = roll(sx * .999, sz * .47285165663945866,
      sx * .407 * Math.cos(a), sz * .407 * Math.sin(a));
    assert.ok(asleep); assert.ok(!b.potted); assert.equal(track.cushion, 0);
    assert.deepEqual(track.potted, []); assert.ok(Math.abs(b.x) <= xRail); assert.ok(Math.abs(b.z) <= zRail);
  }
});
test("positions already behind any pocket are contained, not converted into a score", () => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (const [x, z] of [[sx * (TABLE_L / 2 + .2), sz * cz], [0, sz * (TABLE_W / 2 + .2)]]) {
      const b = createBall(7, x, z), track = makeTrack();
      assert.ok(step([b], dt, track)); assert.ok(!b.potted); assert.deepEqual(track.potted, []);
      assert.ok(Math.abs(b.x) <= xRail); assert.ok(Math.abs(b.z) <= zRail);
    }
  }
});

test("oblique side shots are admitted through the side aperture, not through its neighboring lip", () => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    // At 45 degrees a path aimed inward from x=.060 at the cushion is also
    // inside at capture depth; the .070 path hits the adjacent rail first.
    const v = 1.2 / Math.SQRT2;
    for (const xAtRail of [.060, .070]) {
      const { b, track } = roll(sx * (xAtRail + zRail - .35), sz * .35, -sx * v, sz * v);
      if (xAtRail < .064) {
        assert.ok(b.potted); assert.equal(track.cushion, 0); assert.deepEqual(track.potted, [0]);
      } else {
        assert.ok(!b.potted); assert.ok(track.cushion > 0); assert.ok(sz * b.vz < 0);
      }
    }
  }
});

test("max-power oblique motion cannot step across the solid side lip into the mouth", () => {
  const v = 5.58 / Math.SQRT2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const { b, track } = roll(sx * .257425, sz * .34, -sx * v, sz * v);
    assert.ok(!b.potted); assert.deepEqual(track.potted, []); assert.ok(track.cushion > 0);
    assert.ok(Math.abs(b.x - sx * .066) < 1e-10); assert.equal(b.z, sz * zRail);
    assert.ok(sz * b.vz < 0);
  }
});
test("an inward-pointing corner ray from beyond its cushion is contained, not left open", () => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const b = createBall(7, sx * 1.145, sz * .49), track = makeTrack();
    b.vx = -sx * .2; b.vz = sz * .015;
    step([b], dt, track); assert.ok(!b.potted); assert.deepEqual(track.potted, []);
    assert.equal(b.x, sx * xRail); assert.ok(sx * b.vx < 0); assert.equal(track.cushion, 0);
  }
});
