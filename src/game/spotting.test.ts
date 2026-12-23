import assert from "node:assert/strict";
import test from "node:test";
import { BALL_R, FOOT_X, createBall, canPlace, spotEight } from "./physics.ts";
import { spotNine } from "./nine.ts";
for (const [id, spot, tries, gap] of [[8, spotEight, 12, BALL_R * 2.1], [9, spotNine, 9, BALL_R * 2.2]] as const) {
  const validate = (target: ReturnType<typeof createBall>, balls: ReturnType<typeof createBall>[]) => {
    assert.equal(target.potted, false);
    assert.equal(target.vx, 0); assert.equal(target.vz, 0);
    for (const other of balls) if (other !== target && !other.potted) {
      assert.ok(Math.hypot(target.x-other.x,target.z-other.z) >= 2*BALL_R, `${id} overlaps ${other.id}`);
    }
  };
  test(`${id} does not respot on live cue`, () => {
    const cue=createBall(0,FOOT_X,0), target=createBall(id,1,-.4);
    target.potted=true; target.vx=2; target.vz=1;
    const balls=[cue,target];
    assert.equal(canPlace(balls,FOOT_X,0,false),true);
    spot(balls); validate(target,balls);
    assert.equal(cue.x, FOOT_X); assert.equal(cue.z, 0);
  });
  test(`${id} validates crowded fallback`, () => {
    const cue=createBall(0,FOOT_X,.12), target=createBall(id,1,-.4);
    target.potted=true;
    const balls=[cue,target];
    for(let i=0;i<tries;i+=2) balls.push(createBall(i/2+1,FOOT_X-(i+.5)*gap,0));
    spot(balls); validate(target,balls);
    assert.equal(cue.x, FOOT_X); assert.equal(cue.z, .12);
  });
  test(`${id} free foot spot unchanged`, () => {
    const cue=createBall(0,-.4,0), target=createBall(id,1,-.4); target.potted=true;
    const balls=[cue,target]; spot(balls); validate(target,balls);
    assert.equal(target.x,FOOT_X); assert.equal(target.z,0);
  });
}
