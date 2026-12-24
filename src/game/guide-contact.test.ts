import test from "node:test";
import assert from "node:assert/strict";
import { aimCast, BALL_R, createBall, makeTrack, strike, step, canPlace, moving, type Ball } from "./physics.ts";
const dt=1/240, D=2*BALL_R;
function settle(balls:Ball[],angle:number,power:number){const s=makeTrack();strike(balls[0]!,angle,power,0,0);for(let n=0;n<2400;n++)if(step(balls,dt,s))return s;assert.fail("table did not settle");}
function reachableTouching(){const ox=-.13,free=createBall(0,ox,0);const freeShot=settle([free],0,0);assert.equal(freeShot.firstHit,null);assert.equal(freeShot.cushion,0);const balls=[createBall(0,ox,0),createBall(1,free.x+D,0),createBall(2,free.x+D+.23,0)];assert.ok(canPlace(balls,ox,0,false));const s=settle(balls,0,0);assert.equal(s.firstHit,null);assert.equal(s.cushion,0);assert.deepEqual(s.potted,[]);assert.ok(!moving(balls));assert.equal(balls[1]!.x-balls[0]!.x,D,"exact double-precision touching from genuine prior shot");return balls;}
test("guide cannot skip a positive submillimetre gap after a real settled shot",()=>{
 const balls=[createBall(0,0,0),createBall(1,.1894827038329596,0),createBall(2,.4189827038329596,0)];assert.ok(canPlace(balls,0,0,false));const approach=settle(balls,0,0);assert.equal(approach.firstHit,null);assert.equal(approach.cushion,0);assert.deepEqual(approach.potted,[]);assert.ok(!moving(balls));
 const nearGap=balls[1]!.x-balls[0]!.x-D;assert.ok(nearGap>0&&nearGap<.001);const guide=aimCast(balls,balls[0]!.x,balls[0]!.z,0,0);const actual=makeTrack();strike(balls[0]!,0,1,0,0);step(balls,dt,actual);assert.equal(actual.firstHit,1);assert.equal(actual.cushion,0);assert.deepEqual(actual.potted,[]);assert.equal(guide.kind,"ball");if(guide.kind==="ball"){assert.equal(guide.id,actual.firstHit);assert.ok(Math.abs(guide.t-nearGap)<1e-12);}
});
test("guide accepts exactly touching inward t=0 from real prior settlement",()=>{
 const balls=reachableTouching();const guide=aimCast(balls,balls[0]!.x,balls[0]!.z,0,0);const s=makeTrack();strike(balls[0]!,0,1,0,0);step(balls,dt,s);assert.equal(s.firstHit,1);assert.equal(s.cushion,0);assert.deepEqual(s.potted,[]);assert.equal(guide.kind,"ball");if(guide.kind==="ball"){assert.equal(guide.id,1);assert.equal(guide.t,0);}
});
test("exactly tangent guide excludes noncontact while true grazing remains a hit",()=>{
 for(const a of [{z:D-.00065,kind:"ball",actual:1},{z:D,kind:"rail",actual:null},{z:D+.00015,kind:"rail",actual:null}] as const){
  const cue=createBall(0,-.02325,0),object=createBall(1,.011625,a.z),balls=[cue,object];assert.ok(canPlace(balls,cue.x,cue.z,false));const guide=aimCast(balls,cue.x,cue.z,0,0);const s=makeTrack();strike(cue,0,1,0,0);for(let i=0;i<3;i++)step(balls,dt,s);assert.equal(s.firstHit,a.actual);if(a.actual===null){assert.equal(object.vx,0);assert.equal(object.vz,0);}assert.equal(guide.kind,a.kind);if(guide.kind==="ball")assert.equal(guide.id,1);
 }
});
test("touching away and hypothetical object rays do not target the object behind them",()=>{
 const balls=reachableTouching();const away=aimCast(balls,balls[0]!.x,balls[0]!.z,Math.PI,0);assert.equal(away.kind,"rail");const next=aimCast(balls,balls[1]!.x,balls[1]!.z,0,1);assert.equal(next.kind,"ball");if(next.kind==="ball")assert.equal(next.id,2);const s=makeTrack();strike(balls[0]!,Math.PI,1,0,0);for(let i=0;i<3;i++)step(balls,dt,s);assert.equal(s.firstHit,null);assert.equal(balls[1]!.vx,0);assert.equal(balls[1]!.vz,0);
});
test("deep overlap, ignored and potted balls do not become hypothetical impacts",()=>{
 const cue=createBall(0,0,0),overlap=createBall(1,D*.5,0),far=createBall(2,.3,0),potted={...createBall(3,.09,0),potted:true};const forward=aimCast([cue,overlap,potted,far],0,0,0,0);assert.equal(forward.kind,"ball");if(forward.kind==="ball")assert.equal(forward.id,2);
});
test("ordinary equally distant geometric tie retains established ray iteration order",()=>{
 const cue=createBall(0,0,0),a=createBall(2,.2,.04),b=createBall(1,.2,-.04);for(const objects of [[a,b],[b,a]]){const hit=aimCast([cue,...objects],0,0,0,0);assert.equal(hit.kind,"ball");if(hit.kind==="ball")assert.equal(hit.id,objects[0]!.id);}
});
