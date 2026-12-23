import test from "node:test";
import assert from "node:assert/strict";
import {createBall,canPlace} from "./physics.ts";
import {makeHarness} from "./match-flow-harness.ts";
import type {EightPlan} from "./ai-eight-guard-protocol.ts";
const table=()=>[
  createBall(0,.7344828642485663,.4088148382492364),
  createBall(1,-.3932831367244944,-.12176938644610348),
  createBall(2,-1.0213881171355024,.30601337321102623),
  createBall(8,-.14913528259377926,-.3102727297041566),
  createBall(11,-.032041483498178425,.01641815801151097),
];
// Production callback harness with synthetic standings, virtual clock/worker
// transport and actual real fixed-step physics; no DOM/native GPU claim.
const independent = [
  { i: 1694, group: "solids", seed: 3997588315, originalFirst: 12, alternativeFirst: 2, positions: [
    [0, -0.44435288346139723, 0.45901192728430035],
    [1, -0.6231555038830267, -0.43952432354912163],
    [2, -0.2847699637059123, 0.3378237240575254],
    [3, 0.8969086880912075, -0.43163507360965014],
    [4, 0.5439065011451022, 0.07106637127697468],
    [5, -0.14140437215100976, -0.1938141115382314],
    [8, 0.8477292036055588, -0.49839617749676113],
    [9, 1.0302997434861028, 0.31937113910913467],
    [10, 0.21837430797750135, -0.4934187441505492],
    [11, 0.367049124930054, -0.4722704710252583],
    [12, -0.42673571339109917, 0.35089250061661004],
    [13, -0.1908404679736123, 0.3441225178539753],
    [14, -0.7100623923819513, 0.33712940653786067],
    [15, -0.29428128772415224, -0.052380849979817866],
  ],
  original: {"plan":{"angle":-1.7632028408886757,"power":0.40280000000000005,"place":null},"calledPocket":0},
  alternative: {"plan":{"angle":-0.6454729274439618,"power":0.40280000000000005,"place":null},"calledPocket":5},
  },
  { i: 2943, group: "stripes", seed: 1023425150, originalFirst: 3, alternativeFirst: 11, positions: [
    [0, 1.0893364890415222, 0.3999245490669273],
    [9, 0.4954403870855459, 0.11408156082034111],
    [10, -1.0813542215630414, -0.3175993713573553],
    [11, 1.0853740416646005, 0.11118272373452784],
    [8, 1.0775007825076581, -0.36743198202224453],
    [1, -0.5502309152157978, -0.19681579304859043],
    [2, -0.9449666075175628, 0.5283206685941667],
    [3, 0.9032189601100983, 0.3206959392130375],
    [4, -1.079841059991345, 0.2483970594406128],
    [5, 0.3083589321468026, 0.2091444055363536],
    [6, 0.41625996611546734, -0.4681120655871928],
    [7, -0.8525023545837032, -0.5173988869227469],
  ],
  original: {"plan":{"angle":-2.6988413313217445,"power":0.40280000000000005,"place":null},"calledPocket":5},
  alternative: {"plan":{"angle":-1.5903443853033494,"power":0.40280000000000005,"place":null},"calledPocket":3},
  },
  { i: 3313, group: "stripes", seed: 2320520504, originalFirst: 4, alternativeFirst: 10, positions: [
    [0, 0.9503905524639413, -0.517656635330245],
    [9, -0.19983606894034892, -0.5237539542663844],
    [10, 1.0709280028689654, -0.15148028710624203],
    [11, 1.0744899130903185, -0.07425635228399188],
    [8, -0.9698450930882246, -0.05351379392668605],
    [1, -0.046601197519339624, 0.5212890091326089],
    [2, 0.7416723084589466, 0.5229663252934814],
    [3, -0.2134283932973631, -0.2385522217862308],
    [4, 0.5721207225834951, -0.5213318693239243],
    [5, -1.073020727754757, -0.1288677271991037],
  ],
  original: {"plan":{"angle":-3.1314119910268072,"power":0.40280000000000005,"place":null},"calledPocket":4},
  alternative: {"plan":{"angle":1.2576693411019542,"power":0.40280000000000005,"place":null},"calledPocket":1},
  },
] as const;
function xorshift(seed:number){let s=seed>>>0||1;return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296;};}
type H=ReturnType<typeof makeHarness>;
function job(h:H,index=0){const j=h.workerJobs[index];assert.ok(j);assert.equal(j.request.type,"compare-eight");return {...j,request:j.request};}
function status(h:H,index=0){const q=job(h,index).reply;assert.equal(q?.type,"eight-result");return q.result.status;}
function exactStroke(h:H,shot:EightPlan,call:boolean){
 assert.deepEqual(h.strokeInputs,[{id:0,angle:shot.plan.angle,power:shot.plan.power,spin:0,follow:0}]);
 assert.equal(h.rt.logs.length,1);const row=h.rt.logs[0]!;
 assert.equal(row.called,call?shot.calledPocket:null);assert.equal(row.shooter,"rival");
 assert.equal(h.store.getState().wins,0);assert.equal(h.store.getState().losses,0);assert.equal(h.store.getState().result,null);
 return row;
}
async function advanceUntil(h:H,predicate:()=>boolean){
 for(let i=0;!predicate();i++){assert.ok(i<200);assert.ok(h.clock.next());await Promise.resolve();}
}
async function drain(h:H){for(let i=0;h.clock.next();i++){assert.ok(i<100);await Promise.resolve();}}
for(const callPocket of [false,true])test("actual strict eight accepts legal alternative with exact stroke/call: "+callPocket,async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({difficulty:"sharp",callPocket});
  h.rt.fixture(table(),"eight","stripes","rival",true);
  await h.settle();assert.equal(h.workerJobs.length,1);assert.equal(status(h),"accept");
  const p=job(h).request,r=exactStroke(h,p.alternative,callPocket);
  assert.equal(r.firstHit,2);assert.equal(r.railAfter,true);assert.equal(r.foul,null);
  assert.equal(p.original.calledPocket,4);assert.equal(p.alternative.calledPocket,2);assert.equal(r.cuePotted,false);
  assert.equal(h.rt.snap().phase,"aim");await drain(h);assert.equal(h.strokeInputs.length,1);
 }finally{Math.random=old;}
});
for(const f of independent.filter(r=>r.i!==3313))for(const callPocket of [false,true])test("actual guard rejects early black "+f.i+" call="+callPocket,async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({difficulty:"sharp",callPocket}),balls=f.positions.map(([id,x,z])=>createBall(id,x,z));
  h.rt.fixture(balls,"eight",f.group==="solids"?"stripes":"solids","rival",true);
  Math.random=xorshift(f.seed);await h.settle();
  assert.equal(h.workerJobs.length,1);assert.equal(status(h),"reject");
  const p=job(h).request;assert.deepEqual(p.original,f.original);assert.deepEqual(p.alternative,f.alternative);
  const r=exactStroke(h,p.original,callPocket);assert.equal(r.firstHit,f.originalFirst);assert.ok(r.foul);
  assert.ok(!r.potted.includes(8));assert.equal(h.rt.snap().phase,"hand");assert.equal(h.store.getState().coins,260);
  await drain(h);assert.equal(h.strokeInputs.length,1);
 }finally{Math.random=old;}
});
test("shared called-pot adapter: accepted actual pot in different pocket is respotted without foul or extra turn",async()=>{
 const f=independent.find(r=>r.i===3313)!;const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({difficulty:"sharp",callPocket:true});
  h.rt.fixture(f.positions.map(([id,x,z])=>createBall(id,x,z)),"eight","solids","rival",true);
  Math.random=xorshift(f.seed);await h.settle();assert.equal(status(h),"accept");
  const p=job(h).request;assert.deepEqual(p.alternative,f.alternative);
  const r=exactStroke(h,p.alternative,true);
  assert.equal(r.firstHit,f.alternativeFirst);assert.deepEqual(r.potted,[11]);assert.notEqual(r.potLocations[0]?.pocket,r.called);
  assert.deepEqual(r.credited,[]);assert.equal(r.foul,null);assert.equal(h.rt.snap().turn,"you");
  const restored=h.rt.snap().balls.find(b=>b.id===11)!;assert.ok(!restored.potted);
  assert.ok(canPlace(h.rt.snap().balls.filter(b=>b.id!==11),restored.x,restored.z,false));
 }finally{Math.random=old;}
});
test("350 ms timeout plays original exact pair; later accept cannot replace its call or strike",async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({difficulty:"sharp",callPocket:true,policy:"timeout"});
  h.rt.fixture(table(),"eight","stripes","rival",true);
  await h.settle();assert.equal(h.workerJobs.length,1);
  assert.ok(h.workerEvents.includes("late"));assert.equal(status(h),"accept","late result would authorize alternative");
  const p=job(h).request,r=exactStroke(h,p.original,true);assert.equal(r.firstHit,11);assert.ok(r.foul);
  assert.equal(r.called,4);await drain(h);assert.equal(h.strokeInputs.length,1);
 }finally{Math.random=old;}
});
test("replay remains blocked during pending eight guard and one validated shot follows",async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({difficulty:"sharp",callPocket:true});
  h.rt.fixture(table(),"eight","stripes","rival",true);h.rt.seedReplayTape();
  assert.equal(h.rt.guardState().tapeFrames,2);assert.ok(h.clock.next());
  assert.equal(h.workerJobs.length,1);assert.equal(h.rt.snap().called,null);
  h.rt.replay();assert.equal(h.rt.snap().phase,"ai");assert.equal(h.rt.guardState().tapeFrames,2);
  assert.equal(h.workerJobs[0]?.reply,null);assert.equal(h.strokeInputs.length,0);
  await h.settle();assert.equal(status(h),"accept");exactStroke(h,job(h).request.alternative,true);
  assert.equal(h.workerJobs.length,1);
 }finally{Math.random=old;}
});
test("menu and new rack invalidate late accepted eight job",async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({difficulty:"sharp",callPocket:true,policy:"timeout"});
  h.rt.fixture(table(),"eight","stripes","rival",true);assert.ok(h.clock.next());assert.equal(h.workerJobs.length,1);
  h.rt.menu();h.rt.begin("nine");const fresh=h.rt.snap();await drain(h);
  assert.deepEqual(h.rt.snap(),fresh);assert.equal(h.strokeInputs.length,0);assert.equal(h.rt.logs.length,0);
  assert.equal(status(h),"accept");assert.ok(h.workerEvents.includes("late"));
 }finally{Math.random=old;}
});
for(const at of ["pending","accepted-glide","fired-shot"] as const)test("simulated native loss/restoration during actual eight guard: "+at,async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({difficulty:"sharp",callPocket:true,policy:at==="pending"?"timeout":"respond"});
  h.rt.fixture(table(),"eight","stripes","rival",true);assert.ok(h.clock.next());assert.equal(h.workerJobs.length,1);
  if(at!=="pending"){
   await advanceUntil(h,()=>h.rt.snap().called!==null);assert.equal(status(h),"accept");assert.equal(h.rt.snap().called,2);
  }
  if(at==="fired-shot"){
   await advanceUntil(h,()=>h.rt.snap().phase==="stroke");
   for(let i=0;h.rt.snap().phase==="stroke";i++){assert.ok(i<100);h.rt.tick();}
   assert.equal(h.rt.snap().phase,"shot");assert.equal(h.strokeInputs.length,1);
  }
  const before=h.rt.snap();h.rt.lose();await Promise.resolve();
  const frozen=h.rt.snap();assert.equal(h.rt.guardState().graphics,"lost");assert.equal(frozen.life,before.life+1);
  assert.deepEqual(frozen.balls,before.balls);assert.equal(frozen.called,at==="fired-shot"?2:null);
  assert.equal(h.rt.resume(),false);
  h.rt.restore();assert.equal(h.rt.guardState().graphics,"restore-ready");
  for(let i=0;i<5;i++){h.rt.tick();if(h.clock.next())await Promise.resolve();}
  assert.deepEqual(h.rt.snap().balls,frozen.balls);assert.equal(h.workerJobs.length,1);
  assert.equal(h.strokeInputs.length,at==="fired-shot"?1:0);
  h.policy("respond");assert.equal(h.rt.resume(),true);assert.equal(h.rt.resume(),false);
  await h.settle();await drain(h);
  const jobs=at==="fired-shot"?1:2;assert.equal(h.workerJobs.length,jobs);
  assert.deepEqual(h.graphicsEvents,["lost","restore-ready","running"]);
  assert.equal(status(h,jobs-1),"accept");const r=exactStroke(h,job(h,jobs-1).request.alternative,true);
  assert.equal(r.firstHit,2);assert.equal(r.foul,null);
  if(at==="pending")assert.ok(h.workerEvents.includes("late"));
 }finally{Math.random=old;}
});
