import { test } from "node:test";
import assert from "node:assert/strict";
import { BALL_R, TABLE_L, TABLE_W, createBall, makeTrack, step } from "./physics.ts";

function bounce(axis: "x" | "z", side: number, spin: number, lateral = .3) {
  const b = axis === "x"
    ? createBall(0, side * (TABLE_L / 2 - BALL_R - .001), side * .18)
    : createBall(0, side * .4, side * (TABLE_W / 2 - BALL_R - .001));
  b.vx = side * (axis === "x" ? 2 : lateral);
  b.vz = side * (axis === "z" ? 2 : lateral);
  b.spin = spin;
  const shot = makeTrack();
  step([b], 1 / 240, shot);
  assert.ok(shot.cushion > 1.9 && !b.potted);
  assert.ok(side * (axis === "x" ? b.vx : b.vz) < 0);
  return { b, shot };
}

for (const axis of ["x", "z"] as const) {
  for (const spin of [-1, 0, 1]) {
    test(`rail ${axis} rotation preserves signed spin ${spin}`, () => {
      const positive = bounce(axis, 1, spin);
      const negative = bounce(axis, -1, spin);
      for (const k of ["x", "z", "vx", "vz"] as const) {
        assert.ok(Math.abs(positive.b[k] + negative.b[k]) < 1e-10,
          `${k}: ${positive.b[k]}, ${negative.b[k]}`);
      }
      assert.equal(positive.b.spin, negative.b.spin);
      assert.equal(positive.shot.cushion, negative.shot.cushion);
    });
  }
}

for (const axis of ["x", "z"] as const) {
  test(`rail ${axis} head-on spin throw preserves the positive wall convention`, () => {
    for (const spin of [-1, 0, 1]) {
      const positive = bounce(axis, 1, spin, 0).b;
      const negative = bounce(axis, -1, spin, 0).b;
      const a = axis === "x" ? positive.vz : positive.vx;
      const b = axis === "x" ? negative.vz : negative.vx;
      if (spin === 0) { assert.ok(a === 0 && b === 0); }
      else { assert.ok(a * spin * (axis === "x" ? 1 : -1) > .1); }
      assert.ok(Math.abs(a + b) < 1e-12);
    }
  });
}
test("ball-ball spin transfer remains invariant to rotation and pair ordering",()=>{
  for(const spin of [-1,1])for(const follow of [-.5,.5]){
    function collide(side:-1|1,reverse:boolean){
      const cue=createBall(0,0,0),object=createBall(1,side*(2*BALL_R+.002),side*.012);
      cue.vx=side*2;cue.vz=side*.1;cue.spin=spin;cue.follow=follow;
      const shot=makeTrack();step(reverse?[object,cue]:[cue,object],1/240,shot);
      assert.equal(shot.firstHit,1);assert.equal(shot.cushion,0);return [cue,object];
    }
    const reference=collide(1,false);
    for(const side of [-1,1] as const)for(const reverse of [false,true]){
      const next=collide(side,reverse);
      for(let i=0;i<2;i++){
        assert.ok(Math.abs(side*next[i]!.vx-reference[i]!.vx)<1e-12);
        assert.ok(Math.abs(side*next[i]!.vz-reference[i]!.vz)<1e-12);
      }
    }
  }
});
