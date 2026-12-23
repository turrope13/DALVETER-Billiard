import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {stripTypeScriptTypes} from "node:module";
const src=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const start=src.indexOf("  function scheduleRival("),end=src.indexOf("  function begin(next:",start);
assert.ok(start>=0&&end>start);
const schedule=stripTypeScriptTypes(src.slice(start,end));
const sandbox=`
const graphics={running:true}, renderer={getContext:()=>({isContextLost:()=>false})};
let phase='ai',turn='rival',life=1,dead=false,mode='nine',open=true,yourGroup=null,called=null;
let angle=0,power=0,showCue=false,clock=0,strikes=[],balls=[],hud='',searches=0,latest=true,resolveRequest;
const timers=[],frames=[];const publish=(h)=>{hud=h};const useGame={getState:()=>({difficulty:'soft'})};
const window={setTimeout:(fn,delay)=>timers.push({fn,delay})};
const performance={now:()=>clock};const requestAnimationFrame=(fn)=>frames.push(fn);
const lowestUp=()=>1;const cueBall=()=>({});const canPlace=()=>true;
const prepareRivalShot=()=>({kind:'search',balls:[],level:'soft',fallback:{angle:0,power:.266,place:null}});
const safetyClient={search:()=>{searches++;return new Promise(r=>resolveRequest=r)},isLatest:()=>latest,cancel:()=>{latest=false}};
const beginStroke=(p)=>{strikes.push(p);phase='stroke'};
${schedule}
function firstTimer(){timers.shift().fn()}
function drain(){for(let i=0;i<20&&(timers.length||frames.length);i++){if(frames.length){clock+=680;frames.shift()(clock)}else timers.shift().fn()};if(timers.length||frames.length)throw Error('pending callback loop')}
function snap(){return {phase,strikes:[...strikes],searches,frames:frames.length,timers:timers.length}}
return {scheduleRival,firstTimer,drain,snap,resolve(plan){resolveRequest({requestId:1,plan})},cancel(){phase='attract';life++;safetyClient.cancel()},invalidate(){latest=false},changeLife(){life++},over(){phase="over"}};
`;
test("worker result plays exactly the validated shaped plan once",async()=>{
 const s=new Function(sandbox)();s.scheduleRival(false,false);s.firstTimer();assert.deepEqual(s.snap(),{phase:"ai",strikes:[],searches:1,frames:0,timers:0});
 s.resolve({angle:.64934956,power:.525,place:null});await Promise.resolve();s.drain();
 assert.deepEqual(s.snap(),{phase:"stroke",strikes:[.525],searches:1,frames:0,timers:0});
});
test("worker fallback from timeout plays original already-shaped fallback once",async()=>{
 const s=new Function(sandbox)();s.scheduleRival(false,false);s.firstTimer();s.resolve({angle:0,power:.266,place:null});await Promise.resolve();s.drain();
 assert.deepEqual(s.snap(),{phase:"stroke",strikes:[.266],searches:1,frames:0,timers:0});
});
for(const stale of ["cancel","invalidate","changeLife","over"] as const)test("stale worker result ignored: "+stale,async()=>{
 const s=new Function(sandbox)();s.scheduleRival(false,false);s.firstTimer();s[stale]();s.resolve({angle:1,power:.55,place:null});await Promise.resolve();s.drain();
 assert.deepEqual(s.snap(),{phase:stale==="cancel"?"attract":stale==="over"?"over":"ai",strikes:[],searches:1,frames:0,timers:0});
});

test("worker plan remains unchanged across suspended animation frames and resumes one stroke",async()=>{
 const s=new Function(sandbox)();s.scheduleRival(false,false);s.firstTimer();s.resolve({angle:.64934956,power:.525,place:null});await Promise.resolve();
 assert.deepEqual(s.snap(),{phase:"ai",strikes:[],searches:1,frames:1,timers:0});
 // A hidden/suspended renderer does not execute queued RAF; resume preserves exact plan.
 s.drain();assert.deepEqual(s.snap(),{phase:"stroke",strikes:[.525],searches:1,frames:0,timers:0});
});
