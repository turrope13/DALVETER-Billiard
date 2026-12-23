import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createBall, BALL_R, makeTrack, step, strike, moving } from "./physics.ts";
import { judgeNine } from "./nine.ts";
import { findNineSafety } from "./ai-safety.ts";
import { chooseShot, chooseShotDetailed } from "./ai.ts";
import { prepareRivalShot } from "./rival-prepare.ts";
import { runSafetyRequest } from "./ai-safety-protocol.ts";
// Execute the same request/response path as the real worker without creating a browser.
function workerPlan(...args: Parameters<typeof prepareRivalShot>) {
  const request = prepareRivalShot(...args);
  if (request.kind === "ready") return request.plan;
  const reply = runSafetyRequest({ type: "search", id: 1, balls: request.balls, level: request.level });
  return reply?.type === "result" && reply.result.status === "found" ? reply.result.plan : request.fallback;
}
import { shapeShot } from "./difficulty.ts";

const known=()=>[createBall(0,-.8,0),createBall(1,.6,0),createBall(2,-.4,0),createBall(9,.7,.25)];
for(const level of ["soft","club","sharp"] as const){
 test("validated final bank safety, "+level,()=>{
  const balls=known(),before=JSON.stringify(balls),found=findNineSafety(balls,level);
  assert.deepEqual(findNineSafety(balls,level),found);assert.equal(JSON.stringify(balls),before);
  assert.equal(found.status,"found");assert.ok(found.plan);assert.ok(found.ticks<=12000);assert.ok(found.attempts<=48);
  const oldRandom=Math.random; Math.random=()=>.5;
  try {
    assert.equal(chooseShotDetailed(balls,null,true,false,false,1)?.kind,"fallback");
    const final=workerPlan(balls,null,true,false,false,level,true,1);
    assert.deepEqual(final,found.plan,"validated plan was changed or re-shaped");
  } finally { Math.random=oldRandom; }
  const shot=makeTrack();strike(balls[0]!,found.plan.angle,found.plan.power,0,0);let settled=false;
  for(let n=0;n<2880;n++){if(step(balls,1/240,shot)&&!moving(balls)){settled=true;break}}
  const verdict=judgeNine({balls,...shot});assert.ok(settled);assert.equal(shot.firstHit,1);assert.equal(verdict.foul,false);assert.equal(verdict.win,false);assert.equal(verdict.continueTurn,false);
 });
}
test("caged cue returns exhausted, never false legal candidate",()=>{
 const balls=[createBall(0,0,0),createBall(1,.65,0),createBall(9,.7,.25),...Array.from({length:6},(_,i)=>createBall(i+2,.06*Math.cos(i*Math.PI/3),.06*Math.sin(i*Math.PI/3)))];
 for(let i=0;i<balls.length;i++)for(let j=i+1;j<balls.length;j++)assert.ok(Math.hypot(balls[i]!.x-balls[j]!.x,balls[i]!.z-balls[j]!.z)>2*BALL_R);
 const before=JSON.stringify(balls),r=findNineSafety(balls,"club");assert.equal(r.status,"exhausted");assert.equal(r.plan,null);assert.equal(JSON.stringify(balls),before);assert.ok(r.attempts<=48&&r.ticks<=12000);
 const oldRandom=Math.random; Math.random=()=>.5;
 try { const legacy=chooseShot(balls,null,true,false,false,1); assert.ok(legacy);
 assert.deepEqual(workerPlan(balls,null,true,false,false,"club",true,1),shapeShot(legacy,"club")); }
 finally { Math.random=oldRandom; }
});
test("tiny explicit budget enforced and moving table refused",()=>{
 const balls=known(),r=findNineSafety(balls,"club",{trials:1,ticks:1,ticksPerTrial:1440});assert.deepEqual(r,{status:"budget",plan:null,attempts:1,ticks:1});
 balls[0]!.vx=.5;assert.deepEqual(findNineSafety(balls,"club"),{status:"not-ready",plan:null,attempts:0,ticks:0});
});
test("direct pot, ball in hand, club and moving fallback keep legacy plan shaping",()=>{
 const random=Math.random; Math.random=()=>.5;
 try {
  const direct=[createBall(0,-.5,0),createBall(1,0,.2),createBall(9,.8,.2)];
  assert.equal(chooseShotDetailed(direct,null,true,false,false,1)?.kind,"direct");
  const check=(balls:ReturnType<typeof createBall>[],hand:boolean,nine:boolean,only?:number)=>{
   const raw=chooseShot(balls,null,true,hand,false,only);
   const expected=raw?shapeShot(raw,"soft",()=>.5):null;
   assert.deepEqual(workerPlan(balls,null,true,hand,false,"soft",nine,only),expected);
  };
  check(direct,false,true,1);
  check(known(),true,true,1);
  check(known(),false,false,undefined);
  const movingBalls=known();movingBalls[0]!.vx=.5;check(movingBalls,false,true,1);
 } finally {Math.random=random;}
});
