import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { releaseLostShadow } from "./menu-quality.ts";
import { GraphicsPause, guardControls, pauseDecision } from "./context-pause.ts";

// Run the actual view transitions against an explicit virtual timer/RAF queue.
// The browser scenario separately tests real renderer resources, trusted input and the canvas.
const source=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const part=(first:string,last:string)=>{
  const a=source.indexOf(first), b=source.indexOf(last,a+first.length);
  assert.ok(a>=0 && b>a);return stripTypeScriptTypes(source.slice(a,b));
};
const plan=part("  function planRival(", "  function begin(next:");
const release=part("  function disposeExplicitGeometries()", "  function pauseGraphics()");
const recover=part("  function pauseGraphics()", '  canvas.addEventListener("webglcontextlost"');
const initial={id:0,x:-.61,z:.1,vx:0,vz:0,spin:0,follow:0,potted:false};
const placements={x:.31,z:-.28};

function fixture(callPocket = false, missingCall = false) {
  const script=`
    let dead=false,life=8, phase='ai',turn='rival', angle=.4,power=0,showCue=false,open=true,mode='eight',yourGroup=null,pendingRival=null,called=null;
    let strokeFromYou=false, strokeT=0,strokePower=0,strokeFollow=0,strokeSide=0,cuePull=0,cueThrust=0;
    let raf=0,clock=0,now=0,strokeCalls=0,invalid=false,renderFailure=false,planCalls=[],timers=[],frames=[];
    const cue={...initial}, balls=[cue], cueBall=()=>cue, graphics=new GraphicsPause();
    let layoutDirty=false,layoutPending=false,lastDpr=1,lensKey="old";const kitchenOnly=false,kitchenZone={visible:false},renderTrace=[];
    const removed=[],geo=n=>({dispose:()=>removed.push(n)}),ballGeo=geo("balls"),guideGeo=geo("guide"),trailGeos=Array.from({length:16},(_,i)=>geo("trail"+i)),heroTable=Array.from({length:5},(_,i)=>({geometry:geo("hero"+i)})),plaque={geometry:geo("plaque")};
    const canvas={},scene={},camera={},events=[],patches=[],document={getElementById:()=>null};
    const window={setTimeout:fn=>{timers.push(fn)}},requestAnimationFrame=fn=>{frames.push(fn);return frames.length},cancelAnimationFrame=()=>{};
    const tableApi={current:{}},exposeActions=()=>{tableApi.current={}},frame=()=>{};
    const performance={now:()=>now},useGame={getState:()=>({patch:p=>patches.push(p),difficulty:'club',callPocket,foulNotice:null})};
    const cancelCanvasGesture=()=>{},resetKeyboard=()=>{},onGraphicsState=s=>events.push(s);
    let sequence=0, cancelCalls=0, requests=[], useWorker=false;
    const readyPlan={angle:1.9,power:.58,place:{...placements}};
    const prepareRivalShot=(_b,_g,_o,ballInHand,kitchen)=>{planCalls.push({ballInHand,kitchen,cue:{...cue}});return useWorker?{kind:"search",balls,level:"soft",fallback:readyPlan}:{kind:"ready",plan:readyPlan,calledPocket:missingCall?null:planCalls.length===1?4:2}};
    const safetyClient={cancel:()=>{cancelCalls++;sequence++},isLatest:id=>id===sequence,search:()=>new Promise(resolve=>requests.push({id:++sequence,resolve}))};
    const notices=[],lowestUp=()=>1,canPlace=()=>true,pocketName=id=>"луза "+id,publish=(hud,sub)=>notices.push({hud,sub});
    const beginStroke=(p,fromYou)=>{strokeFromYou=fromYou;strokePower=p;phase='stroke';strokeCalls++};
    const spot={shadow:{map:null,mapPass:null,dispose(){}}};
    const renderer={getContext:()=>({isContextLost:()=>invalid}),render:()=>{renderTrace.push('render');if(renderFailure)throw Error('GPU not prepared')}};
    const THREE={PMREMGenerator:class{dispose(){}}},makeEnvironment=()=>({texture:{},dispose(){}}),refreshLayout=(force,restoring)=>{renderTrace.push(["layout",force,restoring,graphics.state,lastDpr,lensKey])},syncBalls=dt=>renderTrace.push(["sync",dt]);
    const updateGuide=()=>renderTrace.push("guide"),placeCueVisual=()=>renderTrace.push("cue"),placeCamera=(time,dt)=>renderTrace.push(["camera",dt]);
    let environmentTarget=makeEnvironment();const releaseEnvironment=()=>{environmentTarget=null;scene.environment=null};
    ${plan}
    ${release}
    ${recover}
    return {
     begin:(worker=false)=>{useWorker=worker;if(worker)mode="nine";planRival(true,true)}, fireTimer:()=>timers.shift()?.(), tick:(dt)=>{now+=dt;frames.shift()?.()},
     lose:()=>{invalid=true;onContextLost({isTrusted:true,preventDefault(){}})},notify:(nativeLost,trusted)=>{invalid=nativeLost;onContextLost({isTrusted:trusted,preventDefault(){}})},released:()=>[...removed],restore:()=>{invalid=false;onContextRestored()},resume:resumeGraphics,
     resolve:(request)=>{const r=requests[request];r.resolve({requestId:r.id,plan:{angle:request===0?-.3:9.9,power:.58,place:{...placements}}})},
     humanStroke:()=>{phase="stroke";turn="you";strokeFromYou=true;called=3},firedShot:()=>{phase="shot";turn="rival";strokeFromYou=false;called=2},
     breakRender:b=>{renderFailure=b},status:()=>({called,notices:[...notices],patches:[...patches],cancelCalls,requests:requests.length,cue:{...cue},angle,phase,strokeCalls,planCalls:[...planCalls],graphics:graphics.state,life,events:[...events],layoutDirty,layoutPending,renderTrace:[...renderTrace]})
    };`;
  return new Function("GraphicsPause","pauseDecision","initial","placements","callPocket","missingCall","releaseLostShadow",script)(GraphicsPause,pauseDecision,initial,placements,callPocket,missingCall,releaseLostShadow);
}

for(const checkpoint of ['wait','glide','post-glide','uncommitted-stroke']) {
  test('real rival callbacks: '+checkpoint+' rollback and exactly one replan after explicit resume',()=>{
    const f=fixture();f.begin();
    if(checkpoint!=='wait'){f.fireTimer();assert.deepEqual({x:f.status().cue.x,z:f.status().cue.z},placements)}
    if(checkpoint==='glide')f.tick(110);
    if(checkpoint==='post-glide'||checkpoint==='uncommitted-stroke') f.tick(690);
    if(checkpoint==='uncommitted-stroke') f.fireTimer();
    const before=f.status();f.lose();const frozen=f.status();
    assert.equal(frozen.graphics,'lost');assert.equal(frozen.life,before.life+1);assert.equal(frozen.layoutDirty,true);assert.equal(frozen.layoutPending,true);assert.deepEqual(frozen.renderTrace,[]);
    assert.deepEqual(frozen.cue,initial);assert.equal(frozen.angle,.4);assert.equal(frozen.phase,'ai');
    assert.equal(f.resume(),false);
    f.restore();f.tick(1000);assert.equal(f.status().graphics,'restore-ready');assert.deepEqual(f.status().renderTrace,[]);
    // Simulate renderer rehydration failure: no replan, no premature unfreeze.
    f.breakRender(true);assert.equal(f.resume(),false);assert.equal(f.status().graphics,'restore-ready');
    f.breakRender(false);assert.equal(f.resume(),true);assert.equal(f.resume(),false);
    assert.deepEqual(f.status().renderTrace.slice(-6),[["layout",true,true,"restore-ready",0,""],["sync",0],"guide","cue",["camera",0],"render"]);
    assert.equal(f.status().layoutPending,false);
    // Let stale and new queues run in the most dangerous order, AFTER explicit resume.
    for(let i=0;i<8;i++){f.fireTimer();f.tick(760)}
    const end=f.status();assert.equal(end.phase,'stroke');assert.equal(end.strokeCalls-before.strokeCalls,1);
    assert.equal(end.planCalls.length-before.planCalls.length,1);
    assert.deepEqual(end.planCalls.at(-1),{ballInHand:true,kitchen:true,cue:initial});
    assert.equal(end.cancelCalls,1);assert.deepEqual(end.events,['lost','restore-ready','running']);
  });
}
test('cached table actions cannot mutate state while paused or after replacing an old capability',()=>{
  let generation=1, allowed=true, calls=0;
  const actions={apply:(n:number)=>{calls+=n}};
  const a=guardControls(actions,()=>allowed&&generation===1), cached=a.apply;
  cached(1);allowed=false;cached(16);a.apply(32);allowed=true;generation++;
  const b=guardControls(actions,()=>allowed&&generation===2);cached(64);b.apply(2);
  assert.equal(calls,3);
});


test("old worker reply after restore cannot move cue, resume creates exactly one new search",async()=>{
 const f=fixture();f.begin(true);f.fireTimer();assert.equal(f.status().requests,1);
 f.lose();assert.equal(f.status().cancelCalls,1);f.restore();assert.equal(f.resume(),true);
 f.fireTimer();assert.equal(f.status().requests,2);
 f.resolve(0);await Promise.resolve();
 assert.deepEqual(f.status().cue,initial);assert.equal(f.status().angle,.4);assert.equal(f.status().strokeCalls,0);
 f.resolve(1);await Promise.resolve();
 for(let i=0;i<8;i++){f.tick(760);f.fireTimer()}
 const end=f.status();assert.equal(end.requests,2);assert.equal(end.strokeCalls,1);assert.equal(end.angle,9.9);
 assert.deepEqual(end.planCalls.at(-1),{ballInHand:true,kitchen:true,cue:initial});
});

for(const checkpoint of ["wait","glide","post-glide","uncommitted-stroke"]){
 test("called eight: context loss "+checkpoint+" revokes obsolete call; resumes with exactly one new call",()=>{
  const f=fixture(true);f.begin();
  if(checkpoint!=="wait"){
   f.fireTimer();assert.equal(f.status().called,4);
   assert.deepEqual(f.status().notices,[{hud:"Ход клуба",sub:"Клуб заказал: луза 4"}]);
  }
  if(checkpoint==="glide")f.tick(110);
  if(checkpoint==="post-glide"||checkpoint==="uncommitted-stroke")f.tick(690);
  if(checkpoint==="uncommitted-stroke")f.fireTimer();
  const before=f.status();f.lose();
  const paused=f.status();assert.equal(paused.called,null);assert.equal(paused.phase,"ai");
  if(checkpoint!=="wait")assert.ok(paused.patches.some((p:{sub?:string})=>p.sub==="Клуб выбирает удар."));
  f.restore();
  // Drain any stale work while natively restored but not explicitly resumed.
  for(let i=0;i<5;i++){f.tick(700);f.fireTimer()}
  const frozen=f.status();assert.equal(frozen.called,null);
  assert.equal(frozen.strokeCalls,before.strokeCalls);assert.equal(frozen.notices.length,before.notices.length);
  assert.equal(f.resume(),true);
  for(let i=0;i<8;i++){f.tick(760);f.fireTimer()}
  const end=f.status();
  const expectedCall=checkpoint==="wait"?4:2;
  assert.equal(end.called,expectedCall);assert.equal(end.phase,"stroke");assert.equal(end.strokeCalls-before.strokeCalls,1);
  assert.equal(end.planCalls.length-before.planCalls.length,1,"only resumed work may plan");
  assert.deepEqual(end.notices.at(-1),{hud:"Ход клуба",sub:`Клуб заказал: луза ${expectedCall}`});
 });
}

test("missing AI call fails closed before placement, glide or stroke",()=>{
 const f=fixture(true,true);f.begin();f.fireTimer();
 const state=f.status();assert.equal(state.called,null);assert.equal(state.phase,"over");assert.deepEqual(state.cue,initial);
 for(let i=0;i<8;i++){f.tick(760);f.fireTimer()}
 assert.equal(f.status().strokeCalls,0);assert.equal(f.status().notices[0]?.hud,"Партия остановлена");
});

test("committed human call survives unexecuted stroke rollback and resume",()=>{
 const f=fixture(true);f.humanStroke();f.lose();
 assert.equal(f.status().phase,"aim");assert.equal(f.status().called,3);
 f.restore();assert.equal(f.resume(),true);
 assert.equal(f.status().called,3);assert.equal(f.status().planCalls.length,0);
});
test("already-fired rival shot retains its actual call and never replans on GL resume",()=>{
 const f=fixture(true);f.firedShot();f.lose();
 assert.equal(f.status().phase,"shot");assert.equal(f.status().called,2);
 f.restore();assert.equal(f.resume(),true);
 assert.equal(f.status().phase,"shot");assert.equal(f.status().called,2);assert.equal(f.status().planCalls.length,0);
});

test("only genuine native loss releases every explicitly owned geometry; restore itself does not dispose it",()=>{
  const fake=fixture();fake.notify(false,true);fake.notify(true,false);assert.deepEqual(fake.released(),[]);
  const owned=["balls","guide",...Array.from({length:16},(_,i)=>"trail"+i),"hero0","hero1","hero2","hero3","hero4","plaque"];
  const f=fixture();f.lose();assert.deepEqual(f.released(),owned);
  f.restore();assert.deepEqual(f.released(),owned);
  f.lose();assert.deepEqual(f.released(),[...owned,...owned]);
});
