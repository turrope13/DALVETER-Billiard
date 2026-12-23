import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {stripTypeScriptTypes} from "node:module";
import * as replay from "./replay.ts";
const src=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const chunk=(a:string,b:string)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert.ok(start>=0&&end>start);return src.slice(start,end)};
const scheduleSrc=stripTypeScriptTypes(chunk("  function scheduleRival(","  function begin(next:"));
const replaySrc=chunk("    replay: () => {","    hint: () => {");
const finishSrc=chunk("      if (replayT >= 1.05) {","\n    }\n\n    refreshLayout(); // Phase/HUD may have changed");
// Actual production callbacks executed with stubbed rendering/storage and virtual time.
const sandbox=`
const graphics={running:true}, renderer={getContext:()=>({isContextLost:()=>false})};
let phase='ai',turn='rival',life=1,dead=false,mode='eight',open=true,yourGroup=null,called=null;
let angle=0,power=0,showCue=false,tape=[[],[]],replayT=0,clock=0,strikes=0,hud='Ход клуба',balls=[];
const timers=[],frames=[],replayGhosts=[]; const publish=(h,s)=>{hud=h}; const useGame={getState:()=>({difficulty:'club',hud})};
const window={setTimeout:(fn,delay)=>timers.push({fn,delay})}; const performance={now:()=>clock}; const requestAnimationFrame=(fn)=>frames.push(fn);
const resetKeyboard=()=>{}; const chooseShot=()=>({angle:1,power:.5,place:null});const shapeShot=p=>p; const prepareRivalShot=()=>({kind:"ready",plan:{angle:1,power:.5,place:null}}); const lowestUp=()=>1; const cueBall=()=>({});const canPlace=()=>true;
const beginStroke=()=>{strikes++;phase='stroke'};
${scheduleSrc}
const api={${replaySrc}};
function finish(){if(phase!=='replay')return;replayT=1.05;${finishSrc}}
function snap(){return {phase,turn,strikes,timers:timers.length,frames:frames.length}}
function drain(){for(let i=0;i<20&&(timers.length||frames.length);i++){if(frames.length){clock+=680;frames.shift()(clock)}else timers.shift().fn()};if(timers.length||frames.length)throw Error('pending callback loop')}
return {api,scheduleRival,finish,snap,drain,firstTimer(){timers.shift().fn()},human(){phase='aim';turn='you'},back(){phase='attract';life++},single(){tape=[[]]}};
`;
for(const variant of ["wait","glide","human","single-frame","cancel-wait","cancel-glide"]){
 test(`replay callback: ${variant}`,()=>{
  const s=new Function("canReplayFrom",sandbox)((replay as unknown as {canReplayFrom?:unknown}).canReplayFrom);
  if(variant==="human"){s.human();s.api.replay();assert.equal(s.snap().phase,"replay");s.finish();assert.equal(s.snap().phase,"aim")}
  else if(variant==="single-frame"){s.human();s.single();s.api.replay();assert.equal(s.snap().phase,"aim")}
  else if(variant==="cancel-wait"||variant==="cancel-glide"){s.scheduleRival(false,false);if(variant==="cancel-glide")s.firstTimer();s.back();s.drain();assert.equal(s.snap().strikes,0)}
  else {s.scheduleRival(false,false);if(variant==="glide")s.firstTimer();s.api.replay();assert.equal(s.snap().phase,"ai");s.drain();s.finish();assert.deepEqual(s.snap(),{phase:"stroke",turn:"rival",strikes:1,timers:0,frames:0})}
 });
}
