import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {TABLE_L,TABLE_W,createBall,makeTrack,step,moving} from "./physics.ts";
import {tickPops,spawnPop} from "./pot-pop.ts";
const source=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const part=(first:string,last:string,from=0)=>{const a=source.indexOf(first,from),b=source.indexOf(last,a+first.length);assert.ok(a>=0&&b>a);return stripTypeScriptTypes(source.slice(a,b))};
const init=part("  const pockets = [","  const dia =");
const flashes=part("  function pocketNear(","  function clearTrails(");
const delta=part("    const dt = ","    if (phase === \"aim\" && turn === \"you\")",source.indexOf("  function frame(now:"));
const physics=part('    if (phase === "shot") {','    if (phase === "replay") {',source.indexOf("  function frame(now:"));
const replay=part('    if (phase === "replay") {','    refreshLayout(); // Phase/HUD may have changed',source.indexOf("  function frame(now:"));
function fixture(){
 const scene=new THREE.Scene(),pocketMat=new THREE.MeshStandardMaterial(),brass=new THREE.MeshStandardMaterial();
 const deps={THREE,TABLE_L,TABLE_W,scene,pocketMat,brass,createBall,makeTrack,step,moving,tickPops,spawnPop};
 const fn=new Function(...Object.keys(deps),`
 ${init}
 let aimPocket=-1,clock=1000,phase="attract",pops=[],balls=[createBall(0,0,0)],shot=makeTrack(),shotTime=0,shotTicks=0,acc=0,tape=[],replayT=0,showCue=false;
 const replayGhosts=[],useGame={getState:()=>({hud:"Повтор"})};const recordFrame=()=>{},juiceFromShot=()=>{},finishShot=()=>{phase="aim"},frameLerp=()=>null,publish=()=>{};
 ${flashes}
 function tick(now){${delta}${physics}${replay}tickFlashes(dt);pops=tickPops(pops,dt);return dt;}
 const snap=()=>({clock,phase,shotTime,shotTicks,acc,replayT,balls:balls.map(b=>({...b})),flashes:flashes.map(f=>({life:f.life,visible:f.mesh.visible,opacity:f.mesh.material.opacity})),pops:pops.map(p=>({...p}))});
 return {tick,snap,pot:(x,z)=>{popPocket(x,z);pops=[spawnPop(8,x,z)]},aim:i=>aimPocket=i,shot:()=>{phase="shot";balls[0].vx=1;},replay:()=>{phase="replay";replayT=.5;}};
 `);
 return fn(...Object.values(deps)) as {tick:(now:number)=>number;snap:()=>{clock:number;phase:string;shotTime:number;shotTicks:number;acc:number;replayT:number;balls:ReturnType<typeof createBall>[];flashes:{life:number;visible:boolean;opacity:number}[];pops:ReturnType<typeof spawnPop>[]};pot:(x:number,z:number)=>void;aim:(i:number)=>void;shot:()=>void;replay:()=>void};
}
test("backdated first RAF cannot illuminate all six pockets or rewind logical clock",()=>{
 const f=fixture();assert.equal(f.tick(600),0);assert.equal(f.snap().clock,1000);assert.ok(f.snap().flashes.every(x=>x.life===0&&!x.visible&&x.opacity===0));
 assert.equal(f.tick(900),0);assert.equal(f.snap().clock,1000);assert.ok(f.snap().flashes.every(x=>x.life===0&&!x.visible));
 assert.equal(f.tick(1016),.016);assert.equal(f.snap().clock,1016);assert.ok(f.snap().flashes.every(x=>x.life===0&&!x.visible));
});
test("actual pot remains on selected pocket, ages only forward and caps real elapsed steps",()=>{
 const f=fixture();f.pot(0,.58);assert.equal(f.tick(600),0);
 assert.equal(f.snap().pops[0]!.life,1);assert.equal(f.snap().flashes.filter(x=>x.visible).length,1);assert.equal(f.snap().flashes[5]!.life,1);
 assert.equal(f.tick(1016),.016);assert.ok(Math.abs(f.snap().pops[0]!.life-.9872)<1e-12);assert.ok(Math.abs(f.snap().flashes[5]!.life-.9712)<1e-12);
 assert.equal(f.tick(3000),.05);assert.equal(f.snap().clock,3000);assert.ok(Math.abs(f.snap().flashes[5]!.life-.8812)<1e-12);
 for(let i=1;i<=30;i++)f.tick(3000+i*50);
 assert.ok(f.snap().flashes.every(x=>!x.visible));assert.deepEqual(f.snap().pops,[]);
});
test("intentional aim highlight still visible after a nonnegative first RAF",()=>{
 const f=fixture();f.aim(3);assert.equal(f.tick(999),0);assert.equal(f.snap().flashes.filter(x=>x.visible).length,1);assert.equal(f.snap().flashes[3]!.life,.72);
});
test("paused/resumed real fixed-step shot cannot accrue negative simulation time",()=>{
 const f=fixture();f.shot();const before=f.snap();assert.equal(f.tick(600),0);const back=f.snap();assert.deepEqual(back.balls,before.balls);assert.equal(back.shotTime,0);assert.equal(back.acc,0);assert.equal(back.shotTicks,0);
 const dt=f.tick(1017);assert.equal(dt,.017);const after=f.snap();assert.equal(after.shotTicks,4);assert.equal(after.shotTime,.017);assert.ok(after.acc>=0&&after.acc<1/240);
 const expected=createBall(0,0,0);expected.vx=1;const shot=makeTrack();for(let i=0;i<4;i++)step([expected],1/240,shot);assert.deepEqual(after.balls,[expected]);
});
test("replay elapsed remains monotonic over a backdated RAF",()=>{
 const f=fixture();f.replay();assert.equal(f.tick(600),0);assert.equal(f.snap().replayT,.5);assert.equal(f.tick(1016),.016);assert.equal(f.snap().replayT,.508);
});
