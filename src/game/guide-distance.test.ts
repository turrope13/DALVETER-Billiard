import {BufferGeometry,BufferAttribute,Line,LineDashedMaterial,Vector3} from "three";
import assert from "node:assert/strict";
import test from "node:test";
import {updateGuideData} from "./guide-distance.ts";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {aimCast,BALL_R,createBall,HEAD_STRING} from "./physics.ts";

const bytes=(a:Float32Array)=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
const source=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
test("reused guide storage exactly matches pinned Three line distance/position bytes",()=>{
 const positions=new Float32Array(27),distances=new Float32Array(9);
 const reference=new BufferGeometry(),oldPos=new BufferAttribute(new Float32Array(27),3);
 reference.setAttribute("position",oldPos);const line=new Line(reference,new LineDashedMaterial());
 let rand=0x5ca1ab1e;const rnd=()=>{rand^=rand<<13;rand^=rand>>>17;rand^=rand<<5;return(rand>>>0)/4294967296};
 for(let i=0;i<4098;i++){
   const points=i===4096?Array<number>(9).fill(0):i===4097?[-0,0,0,-0,0,0,1e-12,.01,0]:[-.64,.0105,0,Math.sin(i*.012)*1.3,.0105,Math.cos(i*.012)*.63,(rnd()-.5)*2.1,.0105,(rnd()-.5)*.8];
   oldPos.array.set(points);line.computeLineDistances();updateGuideData(positions,distances,points);
   assert.ok(bytes(positions).equals(bytes(oldPos.array as Float32Array)));
   assert.ok(bytes(distances).equals(bytes(reference.getAttribute("lineDistance").array as Float32Array)));
   assert.equal(updateGuideData(positions,distances,points),false);
 }
});
test("actual guide update reuses attributes and applies visibility/ghost/pocket independent of data dirtiness",()=>{
 const a=source.indexOf("  function updateGuide()"),b=source.indexOf("  function placeCueVisual()",a);
 assert.ok(a>=0&&b>a);const actual=stripTypeScriptTypes(source.slice(a,b));
 const script=`
 const balls=[createBall(0,HEAD_STRING,0),createBall(1,.21,0),createBall(8,.42,.3)],cueBall=()=>balls[0];
 let mode="eight",phase="aim",angle=0,aimPocket=-1,called=null,callPocket=true;
 const useGame={getState:()=>({callPocket})},pocketNear=()=>2;
 const guideGeo=new THREE.BufferGeometry(),guidePts=new Float32Array(27),guideLineDistances=new Float32Array(9);
 const guideDistances=new THREE.BufferAttribute(guideLineDistances,1);
 guideGeo.setAttribute("position",new THREE.BufferAttribute(guidePts,3));guideGeo.setAttribute("lineDistance",guideDistances);guideGeo.setDrawRange(0,3);
 const guide=new THREE.Line(guideGeo,new THREE.LineDashedMaterial()),ghost={visible:false,position:new THREE.Vector3()};
 ${actual}
 return {updateGuide,angle:a=>angle=a,phase:p=>phase=p,call:n=>called=n,
 inspect:()=>({attr:guideGeo.getAttribute("lineDistance"),positionVersion:guideGeo.getAttribute("position").version,distanceVersion:guideDistances.version,visible:guide.visible,ghost:ghost.visible,pocket:aimPocket,distances:Array.from(guideLineDistances),range:guideGeo.drawRange})};`;
 const f=new Function("THREE","aimCast","BALL_R","HEAD_STRING","createBall","updateGuideData",script)({BufferGeometry,BufferAttribute,Line,LineDashedMaterial,Vector3},aimCast,BALL_R,HEAD_STRING,createBall,updateGuideData);
 f.updateGuide();const first=f.inspect();assert.equal(first.visible,true);assert.equal(first.ghost,true);assert.equal(first.positionVersion,1);assert.equal(first.distanceVersion,1);assert.deepEqual(first.range,{start:0,count:3});
 for(let i=0;i<60;i++)f.updateGuide();assert.deepEqual(f.inspect(),first);
 f.call(4);f.updateGuide();const withCall=f.inspect();assert.equal(withCall.pocket,4);assert.equal(withCall.distanceVersion,1);
 f.angle(.37);f.updateGuide();const changed=f.inspect();assert.equal(changed.attr,first.attr);assert.equal(changed.positionVersion,2);assert.equal(changed.distanceVersion,2);assert.notDeepEqual(changed.distances,first.distances);assert.equal(changed.pocket,4);
 f.phase("shot");f.updateGuide();assert.equal(f.inspect().visible,false);assert.equal(f.inspect().ghost,false);assert.equal(f.inspect().pocket,-1);
 f.phase("aim");f.updateGuide();assert.equal(f.inspect().visible,true);assert.equal(f.inspect().distanceVersion,2);assert.equal(f.inspect().pocket,4);
});
