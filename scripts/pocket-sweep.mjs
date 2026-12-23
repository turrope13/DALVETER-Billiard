// Run independently on two immutable controls plus candidate; only first events count.
// Usage: node scripts/pocket-sweep.mjs C4-physics.ts rejected-physics.ts candidate-physics.ts
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const paths = process.argv.slice(2).map(p=>resolve(p));
if(paths.length!==3) throw Error('three source paths required: C4, rejected, candidate');
const [c4,rejected,candidate] = await Promise.all(paths.map(p=>import(pathToFileURL(p))));
const { BALL_R, TABLE_L, TABLE_W } = c4;
const dt=1/240, xl=TABLE_L/2-BALL_R,zl=TABLE_W/2-BALL_R,cx=TABLE_L/2-.018,cz=TABLE_W/2-.018;
function roll(engine,x,z,vx,vz){
  const b=engine.createBall(0,x,z),t=engine.makeTrack(); b.vx=vx;b.vz=vz; let feltExcursion=0, escaped=false;
  for(let n=0;n<1200;n++){
    const asleep=engine.step([b],dt,t);
    if(b.potted) {
      const valid=Math.hypot(Math.abs(b.x)-cx,Math.abs(b.z)-cz)<.066 || (Math.abs(b.x)<.064 && Math.abs(b.z)>TABLE_W/2-BALL_R*.28 && Math.abs(b.z)<=TABLE_W/2+.064);
      return {out:valid?'pot':'phantom',feltExcursion,escaped,stoppedOutside:false};
    }
    const ax=Math.abs(b.x),az=Math.abs(b.z);
    feltExcursion=Math.max(feltExcursion,ax-TABLE_L/2,az-TABLE_W/2);
    if(ax>TABLE_L/2+1e-12||az>TABLE_W/2+1e-12){
      const corner=ax>TABLE_L/2-.1 && az>TABLE_W/2-.1 && ax<=cx+.066+1e-12 && az<=cz+.066+1e-12;
      const side=ax<.064 && az<=TABLE_W/2+.064+1e-12;
      if(!corner&&!side)escaped=true;
    }
    if(asleep||t.cushion>0) return {out:t.cushion>0?'rail':'sleep',feltExcursion,escaped,stoppedOutside:asleep && (Math.abs(b.x)>xl+1e-12||Math.abs(b.z)>zl+1e-12)};
  }
  return {out:'timeout',feltExcursion,escaped,stoppedOutside:false};
}
const row=()=>({pot:0,phantom:0,rail:0,sleep:0,timeout:0,pastFelt:0,maxPastFeltMetres:0,escapedPocketEnvelope:0,stoppedOutside:0});
const result={sourceSha256:paths.map(p=>createHash('sha256').update(readFileSync(p)).digest('hex')),dt,anglesDeg:'0..90 inclusive, 0.5 degree steps',impactOffsetsMetres:'-0.085..+0.085 inclusive, 0.005 m steps',distancesMetres:[.12,.2,.3,.45],speedsMps:[.6,.8,1,1.2,1.4,1.6],legal:0,engines:{c4:row(),rejected:row(),candidate:row()},lostByRejected:0,recoveredOfRejectedLosses:0,allC4GenuineLostByCandidate:0,firstUnexpectedExamples:[]};
for(let i=0;i<=180;i++){
 const rad=i*Math.PI/360,u=Math.cos(rad),v=Math.sin(rad);
 for(let j=-17;j<=17;j++) for(const d of result.distancesMetres) {
  const h=j*.005, x=cx-h*v-d*u, z=cz+h*u-d*v;
  if(!c4.canPlace([],x,z,false))continue;
  for(const speed of result.speedsMps){
   result.legal++;
   const trio=[c4,rejected,candidate].map(e=>roll(e,x,z,speed*u,speed*v));
   for(const [k,item] of trio.entries()){
    const st=Object.values(result.engines)[k];st[item.out]++;st.pastFelt+=Number(item.feltExcursion>1e-12);st.maxPastFeltMetres=Math.max(st.maxPastFeltMetres,item.feltExcursion);st.escapedPocketEnvelope+=Number(item.escaped);st.stoppedOutside+=Number(item.stoppedOutside);
   }
   const [old,naive,now]=trio;
   if(old.out==='pot'&&naive.out!=='pot'){
    result.lostByRejected++;result.recoveredOfRejectedLosses+=Number(now.out==='pot');
   }
   if(old.out==='pot'&&now.out!=='pot')result.allC4GenuineLostByCandidate++;
   if((old.out==='pot'&&now.out!=='pot'||now.escaped||now.stoppedOutside||now.out==='phantom'||now.out==='timeout') && result.firstUnexpectedExamples.length<8){result.firstUnexpectedExamples.push({i,deg:i*.5,h,d,speed,x,z,old,naive,now});}
  }
 }
}
console.log(JSON.stringify(result,null,2));
if(!result.legal||result.allC4GenuineLostByCandidate||result.lostByRejected!==result.recoveredOfRejectedLosses||result.engines.candidate.phantom||result.engines.candidate.timeout||result.engines.candidate.escapedPocketEnvelope||result.engines.candidate.stoppedOutside)process.exitCode=1;
