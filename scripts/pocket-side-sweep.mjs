// Side pocket: first-event regression across both ends, oblique entry/exit, slow approaches,
// and adjacent rails. The rejected corner patch is a side-lane control, not a physical oracle.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const paths=process.argv.slice(2).map(p=>resolve(p));if(paths.length!==2)throw Error('control and proposed engine paths required');
const [old,now]=await Promise.all(paths.map(p=>import(pathToFileURL(p))));
const {TABLE_W:w,TABLE_L:l,BALL_R:r}=old,xl=l/2-r,zl=w/2-r,front=w/2-r*.28;
function roll(engine,x,z,vx,vz){const b=engine.createBall(0,x,z),t=engine.makeTrack();b.vx=vx;b.vz=vz;let escaped=false;
 for(let tick=0;tick<1600;tick++){
  const asleep=engine.step([b],1/240,t),ax=Math.abs(b.x),az=Math.abs(b.z);
  if(b.potted)return {event:ax<.064&&az>front&&az<=w/2+.064?'pot':'unexpectedPot',escaped,stoppedOutside:false};
  if(ax>l/2+1e-12||az>w/2+.064+1e-12)escaped=true;
  if(asleep||t.cushion>0)return {event:t.cushion>0?'rail':'sleep',escaped,stoppedOutside:asleep &&(ax>xl+1e-12||az>zl+1e-12)};
 }return {event:'timeout',escaped,stoppedOutside:false};
}
const row=()=>({pot:0,sleep:0,rail:0,unexpectedPot:0,timeout:0,escaped:0,stoppedOutside:0});
const res={sourceSha256:paths.map(p=>createHash('sha256').update(readFileSync(p)).digest('hex')),legal:0,sy:[-1,1],intendedXAtCushionCentres:'-0.09..0.09 m in 0.003 m steps',degreesFromOutwardNormal:'-70..+70 in 5 degree steps',zStartAbs:[.34,.455,.50],speeds:[.24,.4,.6,1.2,3,5.58],control:row(),candidate:row(),lostControlFirstEventPots:0,newPots:0,changedEvents:0,candidatePotCrossings:{bothInside:0,railOutsideOnly:0,captureOutsideOnly:0,bothOutside:0},lostInsideApertureExample:null,lossesByIdealPathAtRailAndCapture:{bothInside:0,railOutsideOnly:0,captureOutsideOnly:0,bothOutside:0},unexpected:[]};
for(const sy of res.sy) for(let ai=-14;ai<=14;ai++){
 const a=ai*5*Math.PI/180,u=Math.sin(a),v=Math.cos(a);
 for(let k=-30;k<=30;k++)for(const z of res.zStartAbs){
  const x=k*.003-(zl-z)*u/v;
  if(!old.canPlace([],x,sy*z,false))continue;
  for(const s of res.speeds){res.legal++;const a=roll(old,x,sy*z,s*u,sy*s*v),b=roll(now,x,sy*z,s*u,sy*s*v);
   for(const [key,y] of [['control',a],['candidate',b]]){res[key][y.event]++;res[key].escaped+=Number(y.escaped);res[key].stoppedOutside+=Number(y.stoppedOutside);}
   const railInside=Math.abs(k*.003)<.064,frontInside=Math.abs(k*.003+(front-zl)*u/v)<.064;
   const crossing=railInside?(frontInside?'bothInside':'captureOutsideOnly'):(frontInside?'railOutsideOnly':'bothOutside');
   if(a.event==='pot'&&b.event!=='pot'){
    res.lossesByIdealPathAtRailAndCapture[crossing]++;
    if(railInside&&!res.lostInsideApertureExample)res.lostInsideApertureExample={x,z,sy,s,ai,k};
   }
   if(b.event==='pot')res.candidatePotCrossings[crossing]++;
   res.changedEvents+=Number(a.event!==b.event);res.lostControlFirstEventPots+=Number(a.event==='pot'&&b.event!=='pot');res.newPots+=Number(a.event!=='pot'&&b.event==='pot');
   if((b.escaped||b.stoppedOutside||b.event==='unexpectedPot'||b.event==='timeout'||(railInside&&a.event==='pot'&&b.event!=='pot')||(b.event==='pot'&&!railInside))&&res.unexpected.length<8)res.unexpected.push({x,z,sy,s,ai,k,a,b});
  }
 }
}
console.log(JSON.stringify(res,null,2));if(!res.legal||res.lossesByIdealPathAtRailAndCapture.bothInside||res.lossesByIdealPathAtRailAndCapture.captureOutsideOnly||res.candidatePotCrossings.railOutsideOnly||res.candidatePotCrossings.bothOutside||res.newPots||res.candidate.unexpectedPot||res.candidate.timeout||res.candidate.escaped||res.candidate.stoppedOutside)process.exitCode=1;
