import test from "node:test";
import assert from "node:assert/strict";
import { makeHarness, seeded } from "./match-flow-harness.ts";
import { createBall, canPlace, HEAD_STRING, type Ball } from "./physics.ts";
import { lowestUp } from "./nine.ts";

const cases=[
 {mode:"eight", seed:1, winner:false, call:true, policy:"respond"},
 {mode:"eight", seed:7, winner:true, call:true, policy:"respond"},
 {mode:"nine", seed:1, winner:false, call:false, policy:"respond"},
 {mode:"nine", seed:3, winner:true, call:false, policy:"respond"},
 {mode:"nine", seed:1, winner:false, call:false, policy:"timeout"},
] as const;

for(const c of cases)test(`production callbacks: complete ${c.mode} rack, seed ${c.seed}, ${c.policy}, called ${c.call}`, async t=>{
 const old=Math.random;Math.random=seeded(c.seed);
 try{
  const h=makeHarness({callPocket:c.call,policy:c.policy});
  h.rt.begin(c.mode);
  const initial=h.rt.snap();
  assert.equal(initial.phase,"hand");assert.equal(initial.balls.length,c.mode==="eight"?16:10);
  for(let n=0;n<100;n++){
   const s=h.rt.snap();
   if(s.phase==="over")break;
   assert.equal(s.turn,"you");
   assert.ok(s.phase==="aim"||s.phase==="hand");
   const choice=s.isBreak
    ?{plan:{angle:c.mode==="eight"?.012:0,power:.98,place:{x:HEAD_STRING-.01,z:0}},calledPocket:3}
    :h.chooseShotDetailed(s.balls,c.mode==="nine"?null:s.yourGroup,c.mode==="nine"||s.open,
      s.phase==="hand",s.kitchenOnly,c.mode==="nine"?lowestUp(s.balls)??undefined:undefined);
   assert.ok(choice,"scripted player must find a plan");
   await h.playHuman(choice.plan,choice.calledPocket);
  }
  const s=h.rt.snap(),state=h.store.getState(),logs=h.rt.logs,last=logs.at(-1)!;
  assert.equal(s.phase,"over");assert.equal(state.phase,"over");assert.equal(state.result?.win,c.winner);
  const terminalBall=c.mode==="eight"?8:9;
  assert.ok(logs.some(r=>r.shooter==="you"));assert.ok(logs.some(r=>r.shooter==="rival"));
  assert.ok(logs.some(r=>r.afterTurn!==r.shooter));assert.ok(logs.some(r=>r.afterTurn===r.shooter&&r.afterPhase!=="over"));
  assert.ok(logs.some(r=>r.firstHit!==null&&r.credited.length));
  assert.equal(logs.filter(r=>r.winner!==null).length,1);assert.equal(last.shooter,c.winner?"you":"rival");
  assert.ok(last.credited.includes(terminalBall));assert.ok(!last.potted.includes(0));assert.equal(last.foul,null);
  if(c.mode==="eight"){
   assert.equal(last.firstHit,8);assert.ok(last.group);
   const own=last.shooter==="you"?last.group:last.group==="solids"?"stripes":"solids";
   assert.ok(!last.liveAfterRaw.some(id=>own==="solids"?id>=1&&id<=7:id>=9));
  } else {
   const lowest=Math.min(...[...last.liveAfterRaw,...last.potted].filter(id=>id>=1&&id<=9));
   assert.equal(last.firstHit,lowest);
  }
  for(const row of logs){
   assert.ok(row.ticks>0&&row.ticks<=2883);
   if(c.call){
    assert.ok(row.called!==null&&row.called>=0&&row.called<=5,"all shooters must call before striking");
    for(const id of row.credited.filter(id=>id!==0))assert.equal(row.potLocations.find(p=>p.id===id)?.pocket,row.called);
   }
   if(row.foul){assert.notEqual(row.afterTurn,row.shooter);assert.ok(row.afterPhase==="hand"||row.afterPhase==="ai");}
  }
  assert.equal(state.wins,c.winner?1:0);assert.equal(state.losses,c.winner?0:1);assert.equal(state.coins,c.winner?330:260);
  if(c.mode==="nine")assert.ok(h.workerEvents.includes("post"));
  if(c.policy==="timeout"){assert.ok(h.workerEvents.includes("terminate"));assert.ok(h.workerEvents.includes("late"));}
  // Drain any delayed transport messages after the match; no second result or stroke.
  const finalBalls=s.balls,shots=logs.length;
  for(let i=0;h.clock.next();i++){assert.ok(i<100);await Promise.resolve();}
  assert.deepEqual(h.rt.snap().balls,finalBalls);assert.equal(logs.length,shots);
  assert.equal(h.store.getState().wins,state.wins);assert.equal(h.store.getState().losses,state.losses);
  t.diagnostic(JSON.stringify({mode:c.mode,seed:c.seed,policy:c.policy,winner:c.winner,shots,fouls:logs.filter(r=>r.foul).length,workerRequests:h.workerEvents.filter(e=>e==="post").length}));
 }finally{Math.random=old}
});

// A real deterministic soft-level fallback physically pots the eight in pocket 2,
// not its intended nearest pocket 4. No hand-mutated shot tracker or potted flags.
const wrongTable=():Ball[]=>[
 createBall(0,0.04805886663030834,-0.14387052208185197),
 createBall(8,-0.030348608172498626,-0.09819882139563563),
 createBall(1,0.5009269460057839,0.1449787813425064),
 createBall(2,0.15587202311027792,0.22628395780920985),
];
test("rival wrong-pocket eight is NOT a win when called pocket is enabled",async()=>{
 const old=Math.random;Math.random=()=>0.011976696783676744;
 try{
  const h=makeHarness({callPocket:true,difficulty:"soft"});
  h.rt.fixture(wrongTable(),"eight","solids","rival",true);
  await h.settle();
  const r=h.rt.logs[0]!,s=h.rt.snap();
  assert.equal(r.firstHit,8);assert.deepEqual(r.potted,[8]);assert.equal(r.potLocations[0]?.pocket,2);
  assert.equal(h.store.getState().result,null,"uncalled eight was credited as a rival win");
  assert.equal(r.called,4);assert.deepEqual(r.credited,[]);assert.equal(r.afterTurn,"you");
  assert.equal(s.balls.find(b=>b.id===8)?.potted,false);assert.equal(s.phase,"hand");
  assert.equal(h.store.getState().wins,0);assert.equal(h.store.getState().losses,0);
  assert.equal(h.store.getState().coins,260);
 }finally{Math.random=old}
});
test("same real shot wins with call mode off; correct called pocket also wins",async()=>{
 const old=Math.random;Math.random=()=>0.011976696783676744;
 try{
  const off=makeHarness({callPocket:false,difficulty:"soft"});
  off.rt.fixture(wrongTable(),"eight","solids","rival",true);await off.settle();
  assert.equal(off.store.getState().result?.win,false);
  assert.deepEqual(off.rt.logs[0]?.credited,[8]);
  Math.random=()=>.5;
  const on=makeHarness({callPocket:true});
  on.rt.fixture([createBall(0,0,.15),createBall(8,0,-.2),createBall(1,.8,.2)],"eight","solids","rival",true);
  await on.settle();
  assert.equal(on.rt.logs[0]?.called,4);assert.deepEqual(on.rt.logs[0]?.credited,[8]);
  assert.equal(on.store.getState().result?.win,false);
 }finally{Math.random=old}
});
test("pending nine-ball search is cancelled via actual menu, late worker cannot strike a new rack",async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({policy:"timeout"});
  h.rt.fixture([createBall(0,-.8,0),createBall(1,.6,0),createBall(2,-.4,0),createBall(9,.7,.25)],"nine",null,"rival",true);
  assert.ok(h.clock.next());assert.deepEqual(h.workerEvents,["post"]);
  assert.equal(h.rt.snap().phase,"ai");
  h.rt.menu();assert.equal(h.rt.snap().phase,"attract");
  assert.ok(h.workerEvents.includes("terminate"));
  h.rt.begin("eight");const fresh=h.rt.snap();assert.equal(fresh.phase,"hand");
  for(let i=0;h.clock.next();i++){assert.ok(i<20);await Promise.resolve();}
  assert.ok(h.workerEvents.includes("late"));
  assert.deepEqual(h.rt.snap(),fresh);assert.equal(h.rt.logs.length,0);
  assert.equal(h.store.getState().result,null);assert.equal(h.store.getState().wins,0);assert.equal(h.store.getState().losses,0);
  const cue=fresh.balls[0]!;assert.ok(canPlace(fresh.balls,cue.x,cue.z,true));
 }finally{Math.random=old}
});
test("player's identical wrong-pocket eight is also returned without victory",()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({callPocket:true});
  h.rt.fixture(wrongTable(),"eight","stripes","you",false);
  // Exact neutral-cue reproduction of the rival's already-shaped physical shot.
  h.rt.aim({angle:2.4872603555579555,power:.26599999999999996,place:null},4);
  for(let i=0;["shot","stroke"].includes(h.rt.snap().phase);i++){assert.ok(i<1000);h.rt.tick();}
  const r=h.rt.logs[0]!;
  assert.deepEqual(r.potted,[8]);assert.equal(r.potLocations[0]?.pocket,2);
  assert.equal(r.called,4);assert.deepEqual(r.credited,[]);assert.equal(r.afterPhase,"ai");
  assert.equal(h.rt.snap().balls.find(b=>b.id===8)?.potted,false);
  assert.equal(h.store.getState().result,null);assert.equal(h.store.getState().wins,0);assert.equal(h.store.getState().losses,0);
  h.rt.menu();
 }finally{Math.random=old}
});
test("real early eight pot loses; foul nine pot returns to table",()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  for(const mode of ["eight","nine"] as const){
   const black=mode==="eight"?8:9,h=makeHarness({callPocket:mode==="eight"});
   h.rt.fixture([createBall(0,0,.15),createBall(black,0,-.2),createBall(1,.8,.2)],mode,mode==="eight"?"solids":null,"you",false);
   h.rt.aim({angle:-Math.PI/2,power:.35,place:null},4);
   for(let i=0;["shot","stroke"].includes(h.rt.snap().phase);i++){assert.ok(i<1000);h.rt.tick();}
   assert.deepEqual(h.rt.logs[0]?.potted,[black]);
   assert.equal(h.rt.logs[0]?.firstHit,black);
   if(mode==="eight"){
    assert.equal(h.store.getState().result?.win,false);
    assert.equal(h.store.getState().losses,1);
   }else{
    assert.equal(h.store.getState().result,null);assert.equal(h.store.getState().losses,0);
    assert.equal(h.rt.logs[0]?.afterTurn,"rival");assert.equal(h.rt.snap().balls.find(b=>b.id===9)?.potted,false);
   }
   h.rt.menu();
  }
 }finally{Math.random=old}
});
test("hotseat and eight reject a missing call; real hotseat handoff clears call and requires second player's independent selection",()=>{
 const old=Math.random;Math.random=seeded(407);
 try{
  for(const mode of ["eight","hotseat"] as const){
   const h=makeHarness({callPocket:true});
   const plan={angle:Math.PI,power:.3,place:null};
   h.rt.begin(mode);h.rt.hand({x:HEAD_STRING-.02,z:0});assert.equal(h.rt.snap().phase,"aim");
   const before=h.rt.snap().balls;h.rt.aim(plan,null);assert.equal(h.rt.snap().phase,"aim");
   assert.equal(h.store.getState().hud,"Назовите лузу");assert.deepEqual(h.rt.snap().balls,before);assert.equal(h.rt.logs.length,0);
   h.rt.aim(plan,0);assert.equal(h.rt.snap().phase,"stroke");
   if(mode==="hotseat"){
    for(let n=0;["stroke","shot"].includes(h.rt.snap().phase);n++){assert.ok(n<1000);h.rt.tick();}
    assert.equal(h.rt.snap().phase,"pass");assert.equal(h.rt.snap().called,null);assert.equal(h.store.getState().hud,"Ход: Игрок 2");
    h.rt.ready();assert.equal(h.rt.snap().phase,"hand");h.rt.hand(h.rt.snap().balls[0]!);
    const ready=h.rt.snap();assert.equal(ready.phase,"aim");h.rt.aim(plan,null);
    assert.equal(h.rt.snap().phase,"aim");assert.equal(h.store.getState().hud,"Назовите лузу");assert.deepEqual(h.rt.snap().balls,ready.balls);
    h.rt.aim(plan,5);assert.equal(h.rt.snap().phase,"stroke");assert.equal(h.rt.snap().called,5);
   }
   h.rt.menu();
  }
 }finally{Math.random=old}
});
