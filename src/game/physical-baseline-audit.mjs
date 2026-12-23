import { createHash } from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createBall,makeTrack,step,strike,TABLE_L,TABLE_W,BALL_R,HEAD_STRING} from './physics.ts';
const dt=1/240,xl=TABLE_L/2-BALL_R;
const headTravel=[];
for(const power of [.25,.5,.75,1]){
  const b=createBall(0,HEAD_STRING,0),tr=makeTrack();strike(b,0,power,0,0);const initial=b.vx;let path=0,rails=0,ticks=0;
  for(;ticks<14400;ticks++){const x=b.x,sign=Math.sign(b.vx);const stop=step([b],dt,tr);path+=Math.abs(b.x-x);if(sign*b.vx<0)rails++;if(stop){ticks++;break;}}
  headTravel.push({power,initialSpeedMps:initial,sampledPathMetres:path,sampledTableLengths:path/TABLE_L,durationSeconds:ticks*dt,railReflections:rails,potted:b.potted,ticks});
}
const rail=[];
for(const speed of [.6,1,1.5,2,2.5,4,5.58])for(const deg of [0,20,45,65]){
  const a=deg*Math.PI/180,vx=speed*Math.cos(a),vz=speed*Math.sin(a),b=createBall(1,xl-vx*dt/2,0),tr=makeTrack();b.vx=vx;b.vz=vz;
  const preFrictionFactor=1-(.82+.18*speed)*dt/speed;
  step([b],dt,tr);rail.push({speedMps:speed,angleFromRailNormalDeg:deg,normalBeforeMps:vx,tangentBeforeMps:vz,normalAfterMps:Math.abs(b.vx),tangentAfterMps:b.vz,normalRatioCorrectedForStepDrag:Math.abs(b.vx)/(vx*preFrictionFactor),tangentRatioCorrectedForStepDrag:deg===0?null:b.vz/(vz*preFrictionFactor),reboundAngleFromNormalDeg:Math.atan2(b.vz,Math.abs(b.vx))*180/Math.PI,rail:tr.cushion>0});
}
console.log(JSON.stringify({physicsSha256:createHash('sha256').update(readFileSync(new URL('./physics.ts',import.meta.url))).digest('hex'),scope:'Observed code-model baseline at actual 240 Hz, not physical measurements/calibration. Head-spot sampled path excludes discarded collision overtravel. Nominal cushion outputs remove built-in per-step drag, not material coefficient.',table:{lengthMetres:TABLE_L,widthMetres:TABLE_W,ballRadiusMetres:BALL_R},headTravel,rail},null,2));
