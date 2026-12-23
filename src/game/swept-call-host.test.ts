import test from "node:test";
import assert from "node:assert/strict";
import {makeHarness} from "./match-flow-harness.ts";
import {createBall,canPlace,BALL_R,TABLE_L,TABLE_W,FOOT_X} from "./physics.ts";
const cx=TABLE_L/2-.018,cz=TABLE_W/2-.018,d=2*BALL_R;
function fixture(id:number,sx:number,sz:number,axis:"x"|"z"){
 const along=.93,across=.47601,behind=.86685;
 const cue=createBall(0,sx*(axis==="x"?behind:cx+across-cz),sz*(axis==="x"?across:cz+behind-cx));
 const obj=createBall(id,sx*(axis==="x"?along:cx+across-cz),sz*(axis==="x"?across:cz+along-cx));
 // Cover the default foot spot and a preferred fallback; a real respot must search safely.
 const bs=[cue,obj,createBall(id===9?1:9,FOOT_X,0),createBall(id===9?2:10,FOOT_X,.12)];
 assert.ok(canPlace(bs,cue.x,cue.z,false));assert.ok(canPlace([],obj.x,obj.z,false));
 return {bs,angle:Math.atan2(axis==="z"?sz:0,axis==="x"?sx:0),pocket:(sx>0?1:0)+(sz>0?2:0)};
}
function run(h:ReturnType<typeof makeHarness>){
 for(let i=0;["stroke","shot"].includes(h.rt.snap().phase);i++){assert.ok(i<1000);h.rt.tick();}
 assert.equal(h.rt.logs.length,1);const row=h.rt.logs[0]!,s=h.rt.snap();
 return {row,s};
}
for(const sx of [-1,1])for(const sz of [-1,1])for(const axis of ["x","z"] as const){
 for(const correct of [true,false])test(`swept eight called-pot ${sx}/${sz}/${axis}, ${correct?"correct":"wrong"}`,()=>{
  const old=Math.random;Math.random=()=>.5;
  try{
   const f=fixture(8,sx,sz,axis),h=makeHarness({callPocket:true});h.rt.fixture(f.bs,"eight","solids","you",false);
   h.rt.aim({angle:f.angle,power:1,place:null},correct?f.pocket:4);
   const {row,s}=run(h),state=h.store.getState(),black=s.balls.find(b=>b.id===8)!;
   assert.equal(row.firstHit,8);assert.deepEqual(row.potted,[8]);assert.equal(row.potLocations.find(p=>p.id===8)?.pocket,f.pocket);
   assert.equal(row.railAfter,false);assert.equal(row.called,correct?f.pocket:4);assert.equal(s.called,null);
   assert.deepEqual(s.balls.map(b=>b.id),f.bs.map(b=>b.id));
   if(correct){
    assert.deepEqual(row.credited,[8]);assert.ok(black.potted);assert.equal(s.phase,"over");assert.equal(state.result?.win,true);assert.equal(state.wins,1);assert.equal(state.losses,0);assert.equal(state.coins,330);
   }else{
    assert.deepEqual(row.credited,[]);assert.ok(!black.potted);assert.equal(state.result,null);assert.equal(state.wins,0);assert.equal(state.losses,0);assert.equal(state.coins,260);
    assert.equal(s.turn,"rival");assert.ok(s.phase==="ai");
    for(const other of s.balls.filter(b=>b.id!==8&&!b.potted))assert.ok(Math.hypot(black.x-other.x,black.z-other.z)>=d+.002-1e-10);
    assert.equal(black.vx,0);assert.equal(black.vz,0);assert.ok(canPlace(s.balls.filter(b=>b.id!==8),black.x,black.z,false));
   }
   h.rt.menu();
  }finally{Math.random=old;}
 });
 test(`swept foul nine returns safely ${sx}/${sz}/${axis}`,()=>{
  const old=Math.random;Math.random=()=>.5;
  try{
   const f=fixture(9,sx,sz,axis),h=makeHarness();h.rt.fixture(f.bs,"nine",null,"you",false);
   h.rt.aim({angle:f.angle,power:1,place:null},null);
   const {row,s}=run(h),state=h.store.getState(),nine=s.balls.find(b=>b.id===9)!;
   assert.equal(row.firstHit,9);assert.deepEqual(row.potted,[9]);assert.deepEqual(row.credited,[9]);assert.equal(row.potLocations.find(p=>p.id===9)?.pocket,f.pocket);assert.ok(!row.railAfter);
   assert.ok(!nine.potted);assert.equal(state.result,null);assert.equal(state.wins,0);assert.equal(state.losses,0);assert.equal(state.coins,260);
   assert.equal(s.turn,"rival");assert.equal(s.phase,"ai");assert.deepEqual(s.balls.map(b=>b.id),f.bs.map(b=>b.id));
   for(const other of s.balls.filter(b=>b.id!==9&&!b.potted))assert.ok(Math.hypot(nine.x-other.x,nine.z-other.z)>=d+.002-1e-10);
   assert.equal(nine.vx,0);assert.equal(nine.vz,0);assert.ok(canPlace(s.balls.filter(b=>b.id!==9),nine.x,nine.z,false));h.rt.menu();
  }finally{Math.random=old;}
 });
}

// Feed the exact same already-shaped shot to the real rival scheduler (test-only
// deterministic planner response). All stroke, scoring and respot callbacks are
// production code, and the actual planner is covered in seeded whole matches.
for(const sx of [-1,1])for(const sz of [-1,1])for(const axis of ["x","z"] as const)for(const correct of [true,false])test(`rival scheduler symmetry for swept eight ${sx}/${sz}/${axis}, ${correct?"correct":"wrong"}`,async()=>{
 const old=Math.random;Math.random=()=>.5;
 try{
  const f=fixture(8,sx,sz,axis),call=correct?f.pocket:4,h=makeHarness({callPocket:true,forcedRival:{kind:"ready",plan:{angle:f.angle,power:1,place:null},calledPocket:call}});
  h.rt.fixture(f.bs,"eight","stripes","rival",true);await h.settle();
  const row=h.rt.logs[0]!,s=h.rt.snap(),state=h.store.getState(),black=s.balls.find(b=>b.id===8)!;
  assert.equal(h.rt.logs.length,1);assert.equal(row.shooter,"rival");assert.equal(row.called,call);assert.equal(row.firstHit,8);assert.ok(!row.railAfter);assert.deepEqual(row.potted,[8]);assert.equal(row.potLocations.find(p=>p.id===8)?.pocket,f.pocket);
  assert.deepEqual(s.balls.map(b=>b.id),f.bs.map(b=>b.id));assert.equal(s.called,null);
  if(correct){assert.deepEqual(row.credited,[8]);assert.ok(black.potted);assert.equal(s.phase,"over");assert.equal(state.result?.win,false);assert.equal(state.wins,0);assert.equal(state.losses,1);}
  else{assert.deepEqual(row.credited,[]);assert.ok(!black.potted);assert.equal(state.result,null);assert.equal(state.wins,0);assert.equal(state.losses,0);assert.equal(s.turn,"you");assert.equal(s.phase,"hand");for(const other of s.balls.filter(b=>b.id!==8&&!b.potted))assert.ok(Math.hypot(black.x-other.x,black.z-other.z)>=d+.002-1e-10);}
  h.rt.menu();
 }finally{Math.random=old;}
});
