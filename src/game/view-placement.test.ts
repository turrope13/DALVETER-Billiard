import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {registerHooks,stripTypeScriptTypes} from "node:module";
import {BALL_R,FOOT_X,HEAD_STRING,TABLE_L,TABLE_W,createBall,canPlace,findCuePlacement,spotObjectBall,type Ball} from "./physics.ts";
registerHooks({resolve(specifier,context,next){return next(specifier==="./physics"?"./physics.ts":specifier,context);}});
const {calledOk}=await import("./callshot.ts");
const src=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const chunk=(a:string,b:string)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert.ok(start>=0&&end>start);return stripTypeScriptTypes(src.slice(start,end))};
const respotSrc=chunk("  function respot(","  function applyCalledPots(");
const placeSrc=chunk("  function placeCueAfter(","  function finishDaily(");
function fixture(balls:Ball[]){const body=`let kitchenOnly=false,phase='shot',showCue=true,power=0; const cueBall=()=>balls[0]; const publish=()=>{}; ${respotSrc} ${placeSrc} return {respot,placeCueAfter};`;return new Function("balls","BALL_R","FOOT_X","HEAD_STRING","TABLE_L","TABLE_W","canPlace","findCuePlacement","spotObjectBall",body)(balls,BALL_R,FOOT_X,HEAD_STRING,TABLE_L,TABLE_W,canPlace,findCuePlacement,spotObjectBall)}
const apart=(a:Ball,b:Ball)=>assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=2*BALL_R,`balls ${a.id},${b.id} overlap`);
test("called-pocket respot cannot occupy the live cue position",()=>{const cue=createBall(0,FOOT_X,0),b=createBall(1,1.1,.54);b.potted=true;const balls=[cue,b];fixture(balls).respot(b);assert.equal(b.potted,false);apart(cue,b)});
test("scratch uses a validated fallback instead of the occupied default",()=>{const cue=createBall(0,1.102,.542),b=createBall(1,0,.18);cue.potted=true;const balls=[cue,b];fixture(balls).placeCueAfter("anywhere");assert.equal(cue.potted,false);assert.ok(canPlace(balls,cue.x,cue.z,false));apart(cue,b)});
test("kitchen adjustment tests the destination, not a nearby valid point",()=>{const cue=createBall(0,.2,.1),b=createBall(1,-.525,.1);const balls=[cue,b];fixture(balls).placeCueAfter("kitchen");assert.ok(canPlace(balls,cue.x,cue.z,true));apart(cue,b)});

// Explicit synthetic post-shot input; no claim that these four balls fell in one real shot.
const potsSrc=chunk("  function applyCalledPots(","  function placeCueAfter(");
for(const called of [4,null] as const)test("multi-ball called-pocket respot and scratch remain collision safe: "+called,()=>{
  const balls=[createBall(0,.5,-.5),createBall(1,1.1,.54),createBall(2,-1.1,.54),createBall(8,0,-.55),createBall(9,FOOT_X,0)];
  for(const ball of balls)if(ball.id!==9)ball.potted=true;
  const shot={potted:[0,1,2,8],cuePotted:true};
  const body=`let mode="eight",phase="shot",showCue=false,power=0,kitchenOnly=false; const cueBall=()=>balls[0];
    const useGame={getState:()=>({callPocket:true})},publish=()=>{}; ${respotSrc} ${potsSrc} ${placeSrc}
    applyCalledPots();const before=balls.map(b=>({...b}));if(!placeCueAfter("anywhere"))throw Error("placement fails");return before;`;
  const prior=new Function("balls","shot","called","calledOk","FOOT_X","BALL_R","HEAD_STRING","spotObjectBall","findCuePlacement",body)
    (balls,shot,called,calledOk,FOOT_X,BALL_R,HEAD_STRING,spotObjectBall,findCuePlacement) as Ball[];
  assert.deepEqual(shot.potted,called===4?[0,8]:[0]);assert.equal(shot.cuePotted,true);assert.equal(prior[0]!.potted,true);
  assert.equal(prior[1]!.potted,false);assert.equal(prior[2]!.potted,false);assert.equal(prior[3]!.potted,called===4);
  assert.equal(balls[0]!.potted,false);assert.ok(canPlace(balls,balls[0]!.x,balls[0]!.z,false));
  const live=balls.filter(b=>!b.potted);
  for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++)apart(live[i]!,live[j]!);
});
