// Known discrete-engine limitation; diagnostic, NOT an assertion that the rail result is correct.
import assert from 'node:assert/strict';
import { createBall, makeTrack, canPlace, step } from '../src/game/physics.ts';
const b=createBall(0,.96705,.4761),track=makeTrack();assert.ok(canPlace([b],b.x,b.z,false));b.vx=5.58;
for(let n=1;n<=20;n++){
 const prevX=b.x,predictedX=b.x+b.vx/240;
 step([b],1/240,track);
 if(track.cushion||b.potted){
  const cx=1.102,cz=.542,r=.066;
  const grazed=prevX<cx&&predictedX>cx&&Math.abs(cz-b.z)<r&&Math.hypot(prevX-cx,b.z-cz)>r&&Math.hypot(predictedX-cx,b.z-cz)>r;
  console.log(JSON.stringify({fixture:{x:.96705,z:.4761,angleDeg:0,speed:5.58,dt:1/240},tick:n,prevX,predictedX,actualX:b.x,closestDistance:Math.abs(cz-b.z),wholeChordWithinTick:grazed,outcome:b.potted?'pot':'rail'},null,2));
  break;
 }
}
