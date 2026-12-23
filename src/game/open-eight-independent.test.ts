import test from 'node:test';
import assert from 'node:assert/strict';
import { createBall,canPlace,rackBalls, type Ball } from './physics.ts';
import { makeHarness } from './match-flow-harness.ts';
import { chooseShotDetailed } from './ai.ts';
import { prepareRivalShot } from './rival-prepare.ts';
import { STAKE } from './store.ts';

type Plan={angle:number;power:number;place:null};
const direct:Plan={angle:-Math.PI/2,power:.35,place:null};
const coords: [number,number,number][]=[[0,0,.15],[8,0,-.2]];
// Exact independent neutral cue at a legal rest state; preserve every ball ID,
// including 14 previously potted colored balls.
function fullTable(positions:ReadonlyArray<readonly[number,number,number]>):Ball[]{
 return Array.from({length:16},(_,id)=>{
  const at=positions.find(p=>p[0]===id);const b=createBall(id,at?.[1]??.56,at?.[2]??0);b.potted=!at;return b;
 });
}
function valid(balls:Ball[]){const live=balls.filter(b=>!b.potted);assert.ok(live.every(b=>canPlace(balls.filter(o=>o.id!==b.id),b.x,b.z,false)))}
function execute(h:ReturnType<typeof makeHarness>){
 for(let n=0;['stroke','shot'].includes(h.rt.snap().phase);n++){assert.ok(n<1000);h.rt.tick();}
 assert.equal(h.rt.logs.length,1);return h.rt.logs[0]!;
}
function assertNoResult(h:ReturnType<typeof makeHarness>){const s=h.store.getState();assert.equal(s.result,null);assert.equal(s.wins,0);assert.equal(s.losses,0);assert.equal(s.coins,260)}
async function verifyResult(h:ReturnType<typeof makeHarness>,mode:'eight'|'hotseat',youWin:boolean,seat:0|1,stake:boolean,expectedDetail:string){
 const s=h.store.getState();assert.equal(h.rt.snap().phase,'over');assert.equal(s.phase,'over');assert.ok(s.result);
 assert.equal(s.result.detail,expectedDetail);assert.equal(s.result.win,mode==='hotseat'||youWin);
 if(mode==='eight'){
  assert.equal(s.result.delta,youWin?(stake?STAKE*2:70):stake?-STAKE:0);
  assert.equal(s.wins,youWin?1:0);assert.equal(s.losses,youWin?0:1);assert.equal(s.coins,260+s.result.delta);
 }else{
  assert.equal(s.result.title,`Игрок ${seat+1} победил`);assert.equal(s.result.delta,0);assert.equal(s.wins,0);assert.equal(s.losses,0);assert.equal(s.coins,260);
 }
 const final=h.rt.snap();for(let i=0;i<5;i++)h.rt.tick();for(let i=0;h.clock.next();i++){assert.ok(i<100);await Promise.resolve()}
 assert.deepEqual(h.rt.snap(),final);assert.equal(h.rt.logs.length,1);assert.deepEqual(h.store.getState().result,s.result);assert.equal(h.store.getState().coins,s.coins);assert.equal(h.store.getState().wins,s.wins);assert.equal(h.store.getState().losses,s.losses);
}
for(const shooter of ['human','rival-real','hotseat-0','hotseat-1'] as const)for(const callPocket of [false,true])for(const stake of (shooter.startsWith('hotseat')?[false]:[false,true]))
 test(`${shooter}: legal last open eight, call=${callPocket}, stake=${stake}`,async()=>{
  const prev=Math.random;Math.random=()=>.5;
  try{
   const mode=shooter.startsWith('hotseat')?'hotseat':'eight',seat=shooter==='hotseat-1'?1:0,rival=shooter==='rival-real';
   const h=makeHarness({callPocket,difficulty:'club'}),bs=fullTable(coords);valid(bs);h.store.setState({stakeOn:stake});
   if(rival){
    const plan=chooseShotDetailed(bs,null,true,false,false);assert.equal(plan?.kind,'fallback');assert.equal(plan?.calledPocket,4);
    const prep=prepareRivalShot(bs,null,true,false,false,'club',false);assert.equal(prep.kind,'ready');if(prep.kind==='ready')assert.equal(prep.calledPocket,4);
   }
   h.rt.fixture(bs,mode,null,rival?'rival':'you',rival,seat);
   let resultWrites=0;const un=h.store.subscribe((s,p)=>{if(s.result&&s.result!==p.result)resultWrites++});
   if(rival)await h.settle();else{h.rt.aim(direct,callPocket?4:null);execute(h)}
   assert.equal(h.rt.logs.length,1);const row=h.rt.logs[0]!;assert.equal(row.firstHit,8);assert.deepEqual(row.potted,[8]);assert.deepEqual(row.credited,[8]);assert.equal(row.cuePotted,false);assert.equal(row.called,callPocket?4:null);assert.equal(row.potLocations.find(p=>p.id===8)?.pocket,4);assert.equal(row.openBefore,true);assert.equal(row.breakBefore,false);assert.equal(row.group,null);
   assert.equal(h.rt.snap().balls.filter(b=>!b.potted).length,1);assert.equal(h.rt.snap().balls.length,16);
   await verifyResult(h,mode,!rival,seat,stake,'Восьмёрка');assert.equal(resultWrites,1);un();h.rt.menu();
  }finally{Math.random=prev}
 });

// Different real physics trajectories, discovered independently via bounded
// legal-position scan (evidence/combo-fixtures.json). Both raw pots matter.
const scratch={positions:[[0,.12687563179060818,-.354104880996747],[8,.06641920777037741,-.49901859374018387]] as [number,number,number][],plan:{angle:-2.10574453652495,power:.6828557464759797,place:null} as Plan};
const combo={positions:[[0,.18521757726557553,-.2205178390082438],[8,-.01005223160609603,-.5064693214930595],[1,-.04363062814809382,-.3998653505183757]] as [number,number,number][],plan:{angle:-2.4384221495303624,power:.8924850009498186,place:null} as Plan};
for(const mode of ['eight','hotseat'] as const)for(const scenario of ['wrong','miss','scratch','scratch-wrong','combo','combo-black-call','combo-color-call','color-still-up'] as const)
 test(`${mode}: unchanged ${scenario} guard`,async()=>{
  const prev=Math.random;Math.random=()=>.5;
  try{
   const isScratch=scenario.startsWith('scratch'),isCombo=scenario.startsWith('combo');
   const call=scenario==='wrong'?5:scenario==='scratch-wrong'?2:scenario==='combo-black-call'?4:scenario==='combo-color-call'?5:null;
   const plan=isScratch?scratch.plan:isCombo?combo.plan:scenario==='miss'?{angle:Math.PI,power:.12,place:null} as Plan:direct;
   const positions=isScratch?scratch.positions:isCombo?combo.positions:scenario==='color-still-up'?[...coords,[15,.8,.2] as [number,number,number]]:coords;
   const bs=fullTable(positions);valid(bs);const h=makeHarness({callPocket:call!==null});h.rt.fixture(bs,mode,null,'you',false,0);
   h.rt.aim(plan,call);const row=execute(h);const s=h.rt.snap();
   assert.equal(row.firstHit,scenario==='miss'?null:isCombo?1:8);
   assert.deepEqual(row.potted,scenario==='miss'?[]:isScratch?[8,0]:isCombo?[8,1]:[8]);
   assert.equal(row.cuePotted,isScratch);assert.equal(s.yourGroup,scenario==='combo-color-call'?'solids':null);
   if(scenario==='wrong'||scenario==='scratch-wrong'||scenario==='miss'||scenario==='combo-color-call'){
    assertNoResult(h);assert.deepEqual(row.credited,scenario==='scratch-wrong'?[0]:scenario==='combo-color-call'?[1]:[]);
    assert.ok(!s.balls.find(b=>b.id===8)!.potted);assert.equal(s.open,scenario!=='combo-color-call');
    const black=s.balls.find(b=>b.id===8)!;if(scenario!=='miss')assert.ok(canPlace(s.balls.filter(b=>b.id!==8),black.x,black.z,false));
    assert.equal(s.phase,scenario==='combo-color-call'?'aim':mode==='hotseat'?'pass':'ai');
   }else{
    assert.equal(row.credited.includes(8),true);assert.ok(s.balls.find(b=>b.id===8)!.potted);
    await verifyResult(h,mode,false,1,false,isScratch?'Восьмёрка и фол':'Восьмёрка раньше времени');
   }
   h.rt.menu();
  }finally{Math.random=prev}
 });

// A physically chained production transition, not just a fixture of the
// target state: the last colored ball and cue scratch, no group is assigned,
// the incoming hotseat player uses the real pass/ready/hand controls and then
// pockets the sole eight. Earlier 13 colored balls are fixture history.
for(const color of [1,15])for(const callPocket of [false,true])test(`last color ${color}, scratch then incoming player wins sole open eight, call=${callPocket}`,async()=>{
 const prev=Math.random;Math.random=()=>.5;
 try{
  const h=makeHarness({callPocket}),bs=fullTable([...scratch.positions.map(([id,x,z])=>[id===8?color:id,x,z] as [number,number,number]),[8,0,.2]]);valid(bs);
  h.rt.fixture(bs,'hotseat',null,'you',false,0);h.rt.aim(scratch.plan,callPocket?4:null);execute(h);
  const first=h.rt.logs[0]!;assert.deepEqual(first.potted,[color,0]);assert.deepEqual(first.credited,[color,0]);assert.equal(first.firstHit,color);assert.equal(first.cuePotted,true);assert.equal(h.rt.snap().phase,'pass');assert.equal(h.rt.snap().open,true);assert.equal(h.rt.snap().yourGroup,null);assertNoResult(h);
  h.rt.ready();assert.equal(h.rt.snap().phase,'hand');assert.ok(canPlace(h.rt.snap().balls,0,-.15,false));h.rt.hand({x:0,z:-.15});assert.equal(h.rt.snap().phase,'aim');
  const mid=h.rt.snap();assert.deepEqual(mid.balls.filter(b=>!b.potted).map(b=>b.id),[0,8]);assert.equal(mid.open,true);assert.equal(mid.yourGroup,null);assert.equal(mid.isBreak,false);assert.equal(mid.called,null);
  h.rt.aim({angle:Math.PI/2,power:.35,place:null},callPocket?5:null);
  for(let n=0;['stroke','shot'].includes(h.rt.snap().phase);n++){assert.ok(n<1000);h.rt.tick()}
  assert.equal(h.rt.logs.length,2);const terminal=h.rt.logs[1]!;assert.deepEqual(terminal.potted,[8]);assert.deepEqual(terminal.credited,[8]);assert.equal(terminal.firstHit,8);assert.ok(!terminal.cuePotted);assert.equal(terminal.openBefore,true);assert.equal(h.rt.snap().phase,'over');const s=h.store.getState();assert.equal(s.result?.title,'Игрок 2 победил');assert.equal(s.result?.detail,'Восьмёрка');assert.equal(s.wins,0);assert.equal(s.losses,0);assert.equal(s.coins,260);h.rt.menu();
 }finally{Math.random=prev}
});
