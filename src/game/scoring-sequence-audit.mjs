import assert from 'node:assert/strict';
import {makeHarness,seeded} from './match-flow-harness.ts';
import {canPlace,HEAD_STRING,BALL_R} from './physics.ts';
import {lowestUp,judgeNine} from './nine.ts';
const {judge}=await import('./rules.ts');
const rows=[];const d=2*BALL_R;const ids=a=>a.map(b=>b.id).sort((a,b)=>a-b);const sorted=a=>[...a].sort((a,b)=>a-b);
const modes=[{mode:'eight',call:true,policy:'respond',seeds:[1,2,3,4,5,6,7,8]},{mode:'eight',call:false,policy:'respond',seeds:[1,2,3,4,5,6,7,8]},{mode:'nine',call:false,policy:'respond',seeds:[1,2,3,4,5,6,7,8]},{mode:'nine',call:false,policy:'timeout',seeds:[1,3,5,7]}];
for(const c of modes)for(const seed of c.seeds){
 const old=Math.random;Math.random=seeded(seed);
 try{
  const h=makeHarness({callPocket:c.call,policy:c.policy});h.rt.begin(c.mode);let base=h.rt.snap().balls;
  let humanShots=0;
  for(;humanShots<100;humanShots++){
   const s=h.rt.snap();if(s.phase==='over')break;
   assert.equal(s.turn,'you');assert.ok(s.phase==='aim'||s.phase==='hand');
   const choice=s.isBreak?{plan:{angle:c.mode==='eight'?.012:0,power:.98,place:{x:HEAD_STRING-.01,z:0}},calledPocket:3}:h.chooseShotDetailed(s.balls,c.mode==='nine'?null:s.yourGroup,c.mode==='nine'||s.open,s.phase==='hand',s.kitchenOnly,c.mode==='nine'?lowestUp(s.balls)??undefined:undefined);
   assert.ok(choice);await h.playHuman(choice.plan,choice.calledPocket);
  }
  const logs=h.rt.logs,s=h.rt.snap(),state=h.store.getState(),result={mode:c.mode,call:c.call,policy:c.policy,seed,humanShots,shots:logs.length,completed:s.phase==='over'&&state.result!==null,terminalPhase:s.phase,winner:state.result?.win??null,pottedRaw:0,creditedObjectPots:0,wrongCallRespots:0,eightRespots:0,nineRespots:0,scratches:0,contactShots:0,railShots:0,fouls:0,workerRequests:h.workerEvents.filter(x=>x==='post').length,maxPostOverlapMetres:0};
  const expectedIds=ids(base);assert.equal(new Set(expectedIds).size,c.mode==='eight'?16:10);
  for(const [index,row] of logs.entries()){
   // Production callbacks expose raw state immediately prior to finishShot and the actual post-callback state.
   const raw=row.rawBalls,after=row.afterBalls;
   assert.deepEqual(ids(raw),expectedIds);assert.deepEqual(ids(after),expectedIds);
   assert.equal(new Set(row.potted).size,row.potted.length);
   const newlyPotted=raw.filter(b=>b.potted&&!base.find(x=>x.id===b.id).potted).map(b=>b.id);
   assert.deepEqual(sorted(row.potted),sorted(newlyPotted),`raw tracker mismatch at ${c.mode}/${seed}/${index}`);
   assert.equal(row.cuePotted,row.potted.includes(0));
   for(const p of row.potLocations)if(p.id!==0)assert.ok(p.pocket>=0&&p.pocket<=5);
   result.pottedRaw+=row.potted.length;result.scratches+=Number(row.cuePotted);result.contactShots+=Number(row.firstHit!==null);result.railShots+=Number(row.railAfter);
   const rejected=c.call?row.potted.filter(id=>id!==0&&row.potLocations.find(p=>p.id===id)?.pocket!==row.called):[];
   const expectedCredited=row.potted.filter(id=>!rejected.includes(id));
   assert.deepEqual(row.credited,expectedCredited);
   if(c.call)assert.ok(row.called!==null&&row.called>=0&&row.called<6);
   result.creditedObjectPots+=expectedCredited.filter(id=>id!==0).length;result.wrongCallRespots+=rejected.length;
   const judgeBalls=raw.map(b=>({...b,potted:rejected.includes(b.id)?false:b.potted}));
   const v=c.mode==='nine'?judgeNine({balls:judgeBalls,firstHit:row.firstHit,potted:expectedCredited,cuePotted:row.cuePotted,railAfter:row.railAfter}):judge({isBreak:row.breakBefore,open:row.openBefore,group:row.openBefore?null:row.shooter==='you'?row.group:row.group==='solids'?'stripes':'solids',balls:judgeBalls,firstHit:row.firstHit,potted:expectedCredited,cuePotted:row.cuePotted,railAfter:row.railAfter});
   result.fouls+=Number(v.foul);
   const spots=[...rejected];if(v.spotEight){spots.push(8);result.eightRespots++;}if(v.spotNine){spots.push(9);result.nineRespots++;}
   for(const b of after.filter(b=>b.id!==0)){
    const prior=raw.find(x=>x.id===b.id);assert.equal(b.potted,spots.includes(b.id)?false:prior.potted,`object conservation ${c.mode}/${seed}/${index}/${b.id}`);
   }
   for(const id of spots){
    const b=after.find(b=>b.id===id);assert.ok(b);assert.ok(!b.potted);assert.equal(b.vx,0);assert.equal(b.vz,0);
    assert.ok(canPlace(after.filter(o=>o.id!==id),b.x,b.z,false));
    for(const o of after.filter(o=>o.id!==id&&!o.potted))assert.ok(Math.hypot(b.x-o.x,b.z-o.z)>=d+.002-1e-10,`respot overlaps live ${o.id}`);
   }
   // Measure, rather than silently conflate, pre-existing settled overlap residuals.
   for(let i=0;i<after.length;i++)for(let j=i+1;j<after.length;j++)if(!after[i].potted&&!after[j].potted)result.maxPostOverlapMetres=Math.max(result.maxPostOverlapMetres,d-Math.hypot(after[i].x-after[j].x,after[i].z-after[j].z));
   const terminal=v.win||v.loss;
   if(terminal){const winner=Boolean((v.win&&row.shooter==='you')||(v.loss&&row.shooter!=='you'));assert.equal(row.winner,winner);assert.equal(row.afterPhase,'over');}
   else assert.equal(row.winner,null);
   if(!terminal&&row.cuePotted){const cue=after.find(b=>b.id===0);assert.ok(!cue.potted);assert.ok(canPlace(after,cue.x,cue.z,false)||row.afterPhase==='over');}
   if(v.foul&&!terminal)assert.notEqual(row.afterTurn,row.shooter);
   base=after;
  }
  if(result.completed){assert.equal(state.wins,result.winner?1:0);assert.equal(state.losses,result.winner?0:1);assert.equal(state.coins,result.winner?330:260);assert.equal(logs.filter(r=>r.winner!==null).length,1);}
  else{assert.equal(state.wins,0);assert.equal(state.losses,0);}
  rows.push(result);process.stderr.write(JSON.stringify(result)+'\n');h.rt.menu();
 }finally{Math.random=old;}
}
const sum=key=>rows.reduce((n,r)=>n+(typeof r[key]==='number'?r[key]:Number(r[key])),0);
console.log(JSON.stringify({scope:'Production callback harness, real AI/physics/rules/pots/respot path, deterministic random and mocked worker transport/clock; no browser/device. Outcome assertions exact, no speculative tuning.',matches:rows.length,completed:rows.filter(r=>r.completed).length,incomplete:rows.filter(r=>!r.completed).map(r=>({mode:r.mode,call:r.call,policy:r.policy,seed:r.seed,terminalPhase:r.terminalPhase})),shots:sum('shots'),rawPots:sum('pottedRaw'),creditedObjectPots:sum('creditedObjectPots'),wrongCallRespots:sum('wrongCallRespots'),eightRespots:sum('eightRespots'),nineRespots:sum('nineRespots'),scratches:sum('scratches'),contactShots:sum('contactShots'),railShots:sum('railShots'),fouls:sum('fouls'),workerRequests:sum('workerRequests'),maxPostOverlapMetres:Math.max(...rows.map(r=>r.maxPostOverlapMetres)),rows},null,2));
