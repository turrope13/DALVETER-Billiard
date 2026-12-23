import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {stripTypeScriptTypes} from "node:module";
import {BALL_R,FOOT_X,HEAD_STRING,TABLE_L,TABLE_W,createBall,canPlace,findCuePlacement,spotObjectBall,type Ball} from "./physics.ts";
const src=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const chunk=(a:string,b:string)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert.ok(start>=0&&end>start);return stripTypeScriptTypes(src.slice(start,end))};
const respotSrc=chunk("  function respot(","  function applyCalledPots(");
const placeSrc=chunk("  function placeCueAfter(","  function finishDaily(");
function fixture(balls:Ball[]){const body=`let kitchenOnly=false,phase='shot',showCue=true,power=0; const cueBall=()=>balls[0]; const publish=()=>{}; ${respotSrc} ${placeSrc} return {respot,placeCueAfter};`;return new Function("balls","BALL_R","FOOT_X","HEAD_STRING","TABLE_L","TABLE_W","canPlace","findCuePlacement","spotObjectBall",body)(balls,BALL_R,FOOT_X,HEAD_STRING,TABLE_L,TABLE_W,canPlace,findCuePlacement,spotObjectBall)}
const apart=(a:Ball,b:Ball)=>assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=2*BALL_R,`balls ${a.id},${b.id} overlap`);
test("called-pocket respot cannot occupy the live cue position",()=>{const cue=createBall(0,FOOT_X,0),b=createBall(1,1.1,.54);b.potted=true;const balls=[cue,b];fixture(balls).respot(b);assert.equal(b.potted,false);apart(cue,b)});
test("scratch uses a validated fallback instead of the occupied default",()=>{const cue=createBall(0,1.102,.542),b=createBall(1,0,.18);cue.potted=true;const balls=[cue,b];fixture(balls).placeCueAfter("anywhere");assert.equal(cue.potted,false);assert.ok(canPlace(balls,cue.x,cue.z,false));apart(cue,b)});
test("kitchen adjustment tests the destination, not a nearby valid point",()=>{const cue=createBall(0,.2,.1),b=createBall(1,-.525,.1);const balls=[cue,b];fixture(balls).placeCueAfter("kitchen");assert.ok(canPlace(balls,cue.x,cue.z,true));apart(cue,b)});
