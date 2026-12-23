import assert from "node:assert/strict";
import test from "node:test";
import { BALL_R, aimCast, canPlace, createBall, makeTrack, step, strike } from "./physics.ts";
const dt=1/240, diameter=2*BALL_R;
test("maximum-power grazing sweep is hit from initially legal ball placement", () => {
  const cue=createBall(0,-0.02325,0), object=createBall(1,0.011625,diameter-0.00065);
  const balls=[cue,object], shot=makeTrack();
  assert.ok(canPlace(balls,cue.x,cue.z,false)); strike(cue,0,1,0,0);
  assert.equal(aimCast(balls,cue.x,cue.z,0,0).kind,"ball");
  step(balls,dt,shot); assert.equal(shot.firstHit,null);
  const dx=object.x-cue.x,dz=object.z-cue.z,travel=cue.vx*dt;
  const halfChord=Math.sqrt(diameter**2-dz**2);
  assert.ok(Math.hypot(dx,dz)>diameter && Math.hypot(dx-travel,dz)>diameter);
  assert.ok(dx-halfChord>0 && dx+halfChord<travel);
  step(balls,dt,shot); assert.equal(shot.firstHit,1,"legal glancing hit was skipped by endpoint detection");
  assert.ok(Math.hypot(object.vx,object.vz)>.1);
  assert.ok(Math.hypot(cue.x-object.x,cue.z-object.z)>=diameter-1e-10);
  assert.equal(shot.cushion,0); assert.deepEqual(shot.potted,[]);
});
test("maximum-power head-on hit control at actual fixed step", () => {
  const cue=createBall(0,0,0),object=createBall(1,diameter+.002,0),shot=makeTrack();
  strike(cue,0,1,0,0); step([cue,object],dt,shot);
  assert.equal(shot.firstHit,1); assert.ok(object.vx>5); assert.ok(Math.abs(object.vz)<1e-12);
  assert.ok(Math.hypot(object.x-cue.x,object.z-cue.z)>=diameter-1e-10);
});
test("exact tangent and true near miss do not transfer velocity", () => {
  for(const z of [diameter,diameter+.00015]) {
    const cue=createBall(0,-.02325,0),object=createBall(1,.011625,z),shot=makeTrack();
    strike(cue,0,1,0,0); for(let i=0;i<3;i++) step([cue,object],dt,shot);
    assert.equal(shot.firstHit,null); assert.equal(object.vx,0); assert.equal(object.vz,0);
  }
});
test("earlier swept encounter precedes a later endpoint collision in either ball order", () => {
  for(const reverse of [false,true]) {
    const cue=createBall(0,-.02325,0),early=createBall(2,.011625,.0565),late=createBall(1,.026,-.0562);
    const balls=reverse?[early,late,cue]:[cue,late,early],shot=makeTrack();
    assert.ok(canPlace(balls,cue.x,cue.z,false)); strike(cue,0,1,0,0);
    step(balls,dt,shot); assert.equal(shot.firstHit,null);
    step(balls,dt,shot); assert.equal(shot.firstHit,2);
  }
});
test("simultaneous swept contacts break ties by ball ID, not array order", () => {
  for(const reverse of [false,true]) {
    const cue=createBall(0,-.02325,0),high=createBall(2,.011625,.0565),low=createBall(1,.011625,-.0565);
    const balls=reverse?[high,cue,low]:[low,cue,high],shot=makeTrack();
    strike(cue,0,1,0,0); step(balls,dt,shot); assert.equal(shot.firstHit,null);
    step(balls,dt,shot); assert.equal(shot.firstHit,1);
  }
});
test("a separating endpoint still represents a swept hit even if overlap remains", () => {
  const cue=createBall(0,-.02325,0),object=createBall(1,.018,.0565),balls=[cue,object],shot=makeTrack();
  assert.ok(canPlace(balls,cue.x,cue.z,false)); strike(cue,0,1,0,0);
  step(balls,dt,shot); assert.equal(shot.firstHit,null);
  const endDx=object.x-cue.x-cue.vx*dt,dz=object.z-cue.z;
  assert.ok(endDx<0 && Math.hypot(endDx,dz)<diameter);
  step(balls,dt,shot); assert.equal(shot.firstHit,1); assert.ok(Math.hypot(object.vx,object.vz)>.1);
});
test("an earlier ordinary endpoint contact retains priority over a later grazing sweep", () => {
  for(const reverse of [false,true]) {
    const cue=createBall(0,-.02325,0),later=createBall(1,.011625,.0565),earlier=createBall(3,.0235,-.053);
    const balls=reverse?[later,cue,earlier]:[cue,earlier,later],shot=makeTrack();
    strike(cue,0,1,0,0); step(balls,dt,shot); assert.equal(shot.firstHit,null);
    step(balls,dt,shot); assert.equal(shot.firstHit,3);
  }
});
