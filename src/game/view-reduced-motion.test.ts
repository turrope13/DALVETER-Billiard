import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import * as THREE from "three";
import { EYE_BACK, EYE_HEIGHT, EYE_FOV } from "./camera-frame.ts";
import { createBall, makeTrack, strike, type Ball } from "./physics.ts";
import { applyCue as playCue } from "./cue-stats.ts";
import { snapshotBalls } from "./history.ts";
import { recordFrame } from "./replay.ts";

const source = readFileSync(new URL("./view.ts", import.meta.url), "utf8");
const extract = (start: string, end: string) => {
  const i=source.indexOf(start), j=source.indexOf(end,i+start.length);
  assert.ok(i>=0 && j>i,start);
  return stripTypeScriptTypes(source.slice(i,j));
};
const media=extract("  let cameraMode = useGame.getState().camera;","  let lastHit = 0;");
const cameraBody=extract("  function placeCamera(","  function frame(");
const strokes=extract("  function beginStroke(","  function planRival(");

function query(reduced=false,supported=true) {
  const mediaList={matches:reduced};let calls=0;
  const window=supported?{matchMedia(q:string){calls++;assert.equal(q,"(prefers-reduced-motion: reduce)");return mediaList;}}:{};
  return {window,set(v:boolean){mediaList.matches=v},calls:()=>calls};
}
type CameraFixture={phase?:string;camera?:string;dragging?:boolean;layoutPending?:boolean;trauma?:number};
type CameraSnapshot={position:number[];look:number[];lens:number[];matrix:number[];trauma:number};
function cameraHarness(pref: ReturnType<typeof query>,fixture:CameraFixture={}) {
  return new Function("THREE","window","EYE_BACK","EYE_HEIGHT","EYE_FOV","fixture",`
const useGame={getState:()=>({camera:fixture.camera??"over"})};
let phase=fixture.phase??"attract", angle=.73, dragging=!!fixture.dragging, layoutPending=!!fixture.layoutPending;
let trauma=fixture.trauma??0, shakeOn=true;
const cueBall=()=>({x:-.43,z:.18}), area={position:[0,3.8,.01],fov:41,shiftX:.12,shiftY:-.04},eyeOffset=[.11,-.03];
const camera=new THREE.PerspectiveCamera(32,1,.05,40);camera.position.set(.2,1.7,2.15);
const desired=new THREE.Vector3(),look=new THREE.Vector3(),lookTarget=new THREE.Vector3();
let lens=[];const setLens=(...p)=>{lens=p;};
${media}
${cameraBody}
return {setPhase(v){phase=v;},frame(now,dt){placeCamera(now,dt);return {
position:camera.position.toArray(),look:look.toArray(),lens,matrix:camera.matrixWorld.toArray(),trauma};}};
`)(THREE,pref.window,EYE_BACK,EYE_HEIGHT,EYE_FOV,fixture) as {setPhase(v:string):void;frame(now:number,dt:number):CameraSnapshot};
}
const fixed=[0,1.62,1.85];
const approx=(a:number[],b:number[])=>{
  assert.equal(a.length,b.length);a.forEach((v,i)=>assert.ok(Math.abs(v-b[i]!)<1e-12,`${i}: ${v} != ${b[i]}`));
};

for (const phase of ["attract","over"]) {
  test("reduced motion gives stationary backdrop in "+phase+", including zero-delta GL resume",()=>{
    const pref=query(true),h=cameraHarness(pref,{phase,trauma:.25});
    const frames=[h.frame(0,0),h.frame(16,.016),h.frame(1000,.05),h.frame(5000,.05),h.frame(20000,0)];
    for(const f of frames){approx(f.position,fixed);approx(f.look,[0,0,0]);assert.deepEqual(f.lens,[32,0,0]);approx(f.matrix,frames[0]!.matrix);}
    assert.equal(pref.calls(),1);
  });
}
test("live preference change in an existing backdrop stops orbit immediately and normal orbit resumes smoothly",()=>{
  const pref=query(false),h=cameraHarness(pref,{phase:"attract"});
  const one=h.frame(1000,.05),two=h.frame(2000,.05);assert.notDeepEqual(one.position,two.position);
  pref.set(true);const stopped=h.frame(3000,.05),later=h.frame(6000,.05);
  approx(stopped.position,fixed);assert.deepEqual(stopped.position,later.position);
  pref.set(false);const resumed=h.frame(7000,.05);
  const target=new THREE.Vector3(Math.sin(7000*.00018)*1.85,1.62,Math.cos(7000*.00018)*1.85);
  approx(resumed.position,new THREE.Vector3(...fixed as [number,number,number]).lerp(target,1-Math.exp(-.25)).toArray());
  assert.equal(pref.calls(),1);
});
test("live reduction suppresses residual shake and leaves trauma decay independent",()=>{
  const pref=query(false),h=cameraHarness(pref,{phase:"pass",camera:"over",trauma:.3});
  const now=1000,p=h.frame(now,.01);
  const expected=[0,3.8,.01];assert.notDeepEqual(p.position,expected);
  pref.set(true);const reduced=h.frame(now+10,.01);
  approx(reduced.position,expected);approx([reduced.trauma],[.3-.017-.017]);assert.equal(pref.calls(),1);
});
test("normal orbit retains exact existing position, lens and matrix law; missing matchMedia uses same default",()=>{
  for (const supported of [true,false]) {
    const pref=query(false,supported),h=cameraHarness(pref,{phase:"attract"});
    const reference=new THREE.PerspectiveCamera(32,1,.05,40);reference.position.set(.2,1.7,2.15);
    const target=new THREE.Vector3(),look=new THREE.Vector3();
    for(const [now,dt] of [[0,0],[16,.016],[123,.05],[300,.05],[1000,.05],[20000,.05]]){
      const f=h.frame(now!,dt!);
      target.set(Math.sin(now!*.00018)*1.85,1.62,Math.cos(now!*.00018)*1.85);
      reference.position.lerp(target,1-Math.exp(-5*dt!));reference.lookAt(look);reference.updateMatrixWorld();
      approx(f.position,reference.position.toArray());approx(f.matrix,reference.matrixWorld.toArray());assert.deepEqual(f.lens,[32,0,0]);
    }
    assert.equal(pref.calls(),supported?1:0);
  }
});
test("normal and reduced keep identical interactive camera path when there is no decorative shake",()=>{
  for(const phase of ["aim","hand","shot","replay","ai","pass","stroke"])
    for(const camera of ["eye","over"])
      for(const dragging of [false,true])
        for(const layoutPending of [false,true]) {
          const fixture={phase,camera,dragging,layoutPending};
          const normal=cameraHarness(query(false),fixture), reduced=cameraHarness(query(true),fixture);
          assert.deepEqual(normal.frame(321,.02),reduced.frame(321,.02),JSON.stringify(fixture));
        }
});

function strokeHarness(pref:ReturnType<typeof query>) {
  const balls=[createBall(0,-.8,0),createBall(1,.6,0)],hits:number[][]=[];
  return new Function("window","balls","makeTrack","strike","playCue","snapshotBalls","recordFrame","hits",`
const useGame={getState:()=>({camera:"over",cue:"ash"})};
let phase="aim",angle=.4,power=0,spinSide=.2,spinFollow=-.1,showCue=false,strokeT=0,strokePower=0,strokeSide=0,strokeFollow=0,strokeFromYou=true,strokeReducedMotion=false;
let cuePull=0,cueThrust=0,shot,shotTicks=0,tape=[],acc=0,shotTime=0,lastHit=0,lastCushion=0,lastPotted=0,aimPocket=-1,undoSnap=null,dailyShots=0,pendingRival=null;
let mode="nine",turn="you";const clearTrails=()=>{},publish=()=>{},audio={cue(){}},buzz=()=>{},cueBall=()=>balls[0];
${media}
${strokes}
return {begin:beginStroke,tick:tickStroke,phase:()=>phase,thrust:()=>cueThrust,hits};
`)(pref.window,balls,makeTrack,(b:Ball,a:number,p:number,s:number,f:number)=>{hits.push([a,p,s,f]);strike(b,a,p,s,f)},playCue,snapshotBalls,recordFrame,hits) as {
    begin(power:number,fromYou:boolean):void;tick(dt:number):void;phase():string;thrust():number;
    hits:number[][];
  };
}
test("next stroke observes live preference; in-flight stroke retains its selected duration",()=>{
  const pref=query(false),h=strokeHarness(pref);
  h.begin(.55,false);h.tick(.08);assert.equal(h.phase(),"stroke");assert.equal(h.thrust(),0);
  pref.set(true);h.tick(.16);assert.equal(h.phase(),"shot");
  h.begin(.55,false);h.tick(.03);assert.equal(h.phase(),"stroke");assert.ok(h.thrust()>0);
  pref.set(false);h.tick(.05);assert.equal(h.phase(),"shot");
  h.begin(.55,false);h.tick(.08);assert.equal(h.phase(),"stroke");assert.equal(h.thrust(),0);
  h.tick(.16);assert.equal(h.phase(),"shot");assert.equal(pref.calls(),1);
  assert.deepEqual(h.hits,Array.from({length:3},()=>[.4,.55,0,0]));
});
