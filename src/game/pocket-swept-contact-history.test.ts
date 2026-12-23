import test from "node:test";
import assert from "node:assert/strict";
import { BALL_R, TABLE_L, TABLE_W, createBall, makeTrack, step } from "./physics.ts";
const dt=1/240, xl=TABLE_L/2-BALL_R,zl=TABLE_W/2-BALL_R;
const cases=[
 {name:"ball-separation displacement through the long-rail jaw before later swept entry",axis:"z" as const,ticks:3,crossing:1.0288546354490784,
  cue:[1.0150736435083672,.5256662858770695,3.3308641833324133,1.2913470828490765],object:[1.0579133004781989,.4668678586748367,-3.91856033177751,3.6577373689266435]},
 {name:"outward jaw crossing followed by a contact in a preceding tick",axis:"x" as const,ticks:4,crossing:.46171575639006607,
  cue:[1.0747911916665733,.46552981309010644,2.8954627243335227,-.6639164514880698],object:[1.0765215676574489,.3861022143438381,.3654044292836395,4.830772875134756]},
];
for(const c of cases)for(const sx of [-1,1])for(const sz of [-1,1])test(`${c.name} (${sx},${sz})`,()=>{
 const cue=createBall(0,sx*c.cue[0]!,sz*c.cue[1]!),obj=createBall(7,sx*c.object[0]!,sz*c.object[1]!);
 cue.vx=sx*c.cue[2]!;cue.vz=sz*c.cue[3]!;obj.vx=sx*c.object[2]!;obj.vz=sz*c.object[3]!;
 assert.ok(Math.hypot(cue.x-obj.x,cue.z-obj.z)>2*BALL_R);
 for(const b of [cue,obj])assert.ok(Math.abs(b.x)<xl&&Math.abs(b.z)<zl);
 const shot=makeTrack(),axis=c.axis,other=axis==="x"?"z":"x",lim=axis==="x"?xl:zl,min=axis==="x"?TABLE_W/2-.1:TABLE_L/2-.1;
 let crossing:number|undefined;
 for(let tick=1;tick<=c.ticks;tick++){
  const prev={x:Math.abs(cue.x),z:Math.abs(cue.z)};
  const raw={x:Math.abs(cue.x+cue.vx*dt),z:Math.abs(cue.z+cue.vz*dt)};
  step([cue,obj],dt,shot);
  if(tick!==c.ticks){
   assert.ok(!cue.potted);assert.equal(shot.cushion,0);
   const post={x:Math.abs(cue.x),z:Math.abs(cue.z)};
   if(prev[axis]<=lim&&post[axis]>lim)for(const [a,b] of [[prev,raw],[raw,post]])if(a[axis]<=lim&&b[axis]>lim){
    const f=(lim-a[axis])/(b[axis]-a[axis]);crossing=a[other]+f*(b[other]-a[other]);assert.ok(crossing>min,"prior actual discrete path crosses through the open jaw, not the solid rail");
   }
  }else{
   assert.ok(shot.firstHit===7&&shot.hit>3,"prior pair contact still credited");
   assert.ok(crossing!==undefined&&Math.abs(crossing-c.crossing)<1e-10);
   assert.ok(cue.potted);assert.ok(!obj.potted);assert.deepEqual(shot.potted,[0]);assert.equal(shot.cushion,0);
  }
 }
});
