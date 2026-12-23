import assert from "node:assert/strict";
import test from "node:test";
import { BALL_R, TABLE_L, TABLE_W, canPlace, createBall, makeTrack, step, strike } from "./physics.ts";
const dt=1/240, radius=.066, cx=TABLE_L/2-.018, cz=TABLE_W/2-.018;
const xl=TABLE_L/2-BALL_R, zl=TABLE_W/2-BALL_R;
const d=2*BALL_R;

for(const sx of [-1,1]) for(const sz of [-1,1]) for(const axis of ["x","z"] as const){
  test(`complete max-power corner grazing chord captured (${sx},${sz},${axis})`,()=>{
    const alongStart=.96705, acrossStart=.4761;
    const x=axis==="x"?alongStart:cx+(acrossStart-cz);
    const z=axis==="x"?acrossStart:cz+(alongStart-cx);
    const cue=createBall(0,sx*x,sz*z),shot=makeTrack();
    const angle=Math.atan2(axis==="z"?sz:0,axis==="x"?sx:0);
    assert.ok(canPlace([cue],cue.x,cue.z,false)); strike(cue,angle,1,0,0);
    for(let i=0;i<5;i++){step([cue],dt,shot);assert.ok(!cue.potted);assert.equal(shot.cushion,0);}
    const rx=Math.abs(cue.x)-cx,rz=Math.abs(cue.z)-cz;
    const dx=Math.abs(cue.vx)*dt,dz=Math.abs(cue.vz)*dt;
    assert.ok(Math.hypot(rx,rz)>radius && Math.hypot(rx+dx,rz+dz)>radius);
    const f=-(rx*dx+rz*dz)/(dx*dx+dz*dz);
    assert.ok(f>0&&f<1 && Math.hypot(rx+dx*f,rz+dz*f)<radius);
    assert.ok(step([cue],dt,shot)); assert.ok(cue.potted); assert.equal(shot.cushion,0);
    assert.ok(shot.cuePotted); assert.deepEqual(shot.potted,[0]);
    assert.ok(Math.hypot(Math.abs(cue.x)-cx,Math.abs(cue.z)-cz)<radius);
    assert.ok(Math.abs(cue.x)>xl-.004 || Math.abs(cue.z)>zl-.004);
  });
}
function prepare(){
  const cue=createBall(0,.96705,.4761),shot=makeTrack();strike(cue,0,1,0,0);
  for(let i=0;i<5;i++)step([cue],dt,shot);
  assert.ok(!cue.potted && shot.cushion===0);
  return {cue,shot};
}
test("exact corner tangent and true grazing miss cannot become swept pots",()=>{
  for(const z of [cz-radius,cz-radius-.0001]){
    const cue=createBall(0,.96705,z),shot=makeTrack(); strike(cue,0,1,0,0);
    for(let i=0;i<6;i++)step([cue],dt,shot);
    assert.ok(!cue.potted);assert.deepEqual(shot.potted,[]);assert.ok(shot.cushion>0);assert.ok(cue.vx<0);
  }
});
test("unrelated stationary and moving interior balls cannot suppress an isolated capture",()=>{
  const {cue,shot}=prepare(),object=createBall(3,0,0),other=createBall(4,-.4,0);
  other.vz=1;
  step([object,cue,other],dt,shot);
  assert.ok(cue.potted);assert.deepEqual(shot.potted,[0]);assert.equal(shot.firstHit,null);
  assert.equal(shot.cushion,0);assert.equal(object.x,0);assert.equal(object.z,0);assert.equal(other.z,dt);
});
test("competing ball hit retains the discrete solver rather than preemptively potting",()=>{
  for(const reverse of [false,true]){
    const {cue,shot}=prepare(),object=createBall(3,1.09,.412);object.vz=5;
    const balls=reverse?[object,cue]:[cue,object];
    assert.ok(Math.hypot(object.x-cue.x,object.z-cue.z)>d);
    assert.ok(Math.hypot(object.x-cue.x-cue.vx*dt,object.z-cue.z+object.vz*dt)<d);
    step(balls,dt,shot);
    assert.equal(shot.firstHit,3,"actual competing contact must not be erased by speculative capture");
    assert.ok(object.vz<4,"R3's collision impulse must be applied before any credited score");
    // R3's collision redirects the cue into the endpoint gate; pot is now valid.
    assert.ok(cue.potted);assert.deepEqual(shot.potted,[0]);
  }
});
test("competing earlier rail event conservatively keeps previous solver ordering",()=>{
  const {cue,shot}=prepare(),object=createBall(3,.4,zl-.001);object.vz=2;
  step([object,cue],dt,shot);
  assert.ok(!cue.potted);assert.deepEqual(shot.potted,[]);
  assert.ok(object.vz<0);assert.ok(shot.cushion>0);
});
test("earlier competing contact elsewhere must prevent speculative capture even with a distant cue",()=>{
  const {cue,shot}=prepare(),left=createBall(3,-.4,0),right=createBall(4,-.4+d+.002,0);left.vx=2;
  step([cue,left,right],dt,shot);
  assert.ok(!cue.potted);assert.deepEqual(shot.potted,[]);assert.ok(right.vx>1);
});

test("grazing near the corner after a prior solid-lip crossing is not promoted to a new pot",()=>{
  const cue=createBall(0,1.0310269515458674,.42492892589060555),shot=makeTrack();
  assert.ok(canPlace([cue],cue.x,cue.z,false));
  const a=Math.PI/6;cue.vx=3*Math.cos(a);cue.vz=3*Math.sin(a);
  const firstCrossingZ=cue.z+(xl-cue.x)*cue.vz/cue.vx;
  assert.ok(firstCrossingZ<TABLE_W/2-.1,"the earlier crossing is through solid rail");
  assert.ok(Math.abs((cue.x-cx)*Math.sin(a)-(cue.z-cz)*Math.cos(a))<radius,"the later ray nevertheless meets the circle");
  for(let n=0;n<40&&!cue.potted&&shot.cushion===0;n++)step([cue],dt,shot);
  assert.ok(!cue.potted);assert.deepEqual(shot.potted,[]);assert.ok(shot.cushion>0);
});

test("isolated object-ball sweep credits object, not cue, exactly once",()=>{
  const b=createBall(7,.96705,.4761),shot=makeTrack();shot.firstHit=7;b.vx=5.58;
  const cue=createBall(0,-.5,0);
  for(let n=0;n<20&&!b.potted;n++)step([b,cue],dt,shot);
  assert.ok(b.potted);assert.ok(!cue.potted);assert.equal(shot.cuePotted,false);assert.equal(shot.firstHit,7);
  assert.deepEqual(shot.potted,[7]);assert.equal(shot.cushion,0);assert.equal(shot.railAfter,false);
  assert.ok(step([b,cue],dt,shot));assert.deepEqual(shot.potted,[7]);
});
test("an earlier competing grazing pair cannot be replaced by a speculative corner capture",()=>{
  const {cue,shot}=prepare(),left=createBall(1,-.02325,0),right=createBall(2,.011625,d-.00065);
  strike(left,0,1,0,0);step([left,right],dt,makeTrack());
  // The competing pair has a complete missed chord during this tick, but R3
  // refuses the interior swept contact near a corner. Preserve that existing
  // deferral instead of claiming a sorted global event queue.
  const dx=right.x-left.x,dz=right.z-left.z;
  assert.ok(Math.hypot(dx,dz)>d&&Math.hypot(dx-left.vx*dt,dz)>d);
  assert.ok(dx>0&&dx<left.vx*dt&&Math.abs(dz)<d);
  step([cue,left,right],dt,shot);
  assert.ok(!cue.potted);assert.deepEqual(shot.potted,[]);assert.ok(shot.cushion>0);
});
