import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import test from "node:test";
const source=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const chunk=(a:string,b:string)=>{const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start);return source.slice(start,end)};
const release=chunk("    releaseShot: () => {","    rerack: () => {");
const keyboard=stripTypeScriptTypes(chunk("  function onKeyDown(","  function onPointerDown("));
function fixture(){const body=`const graphics={running:true};let spaceCharge=false,phase='aim',turn='you',fired=0,power=.5;const keys=new Set();const audio={unlock(){}};const fire=()=>fired++;${keyboard} const api={${release}}; const key=(fn,code,interactive=false,repeat=false)=>{let prevented=false;fn({code,repeat,target:{closest:()=>interactive?{}:null},preventDefault:()=>{prevented=true;}});return prevented};return {down:(c,i,r)=>key(onKeyDown,c,i,r),reset:()=>resetKeyboard(),up:(c,i)=>key(onKeyUp,c,i),release:api.releaseShot,state:()=>({spaceCharge,fired,power}),changePhase:p=>{phase=p;}}`;return new Function(body)()}
test("pointer release cannot fire a keyboard-owned charge",()=>{const f=fixture();f.down("Space");f.release();assert.equal(f.state().fired,0);assert.equal(f.state().spaceCharge,true);f.up("Space");assert.equal(f.state().fired,1)});
test("focused UI control keeps normal Space handling",()=>{const f=fixture();assert.equal(f.down("Space",true),false);assert.equal(f.state().spaceCharge,false);f.up("Space",true);assert.equal(f.state().fired,0)});
test("keyboard release after phase changed cannot fire",()=>{const f=fixture();f.down("Space");f.changePhase("hand");f.up("Space");assert.equal(f.state().fired,0);assert.equal(f.state().spaceCharge,false)});

test("held Space repeat after reset cannot rearm a shot",()=>{const f=fixture();f.down("Space");f.reset();f.down("Space",false,true);assert.equal(f.state().spaceCharge,false);f.up("Space");assert.equal(f.state().fired,0)});
test("fresh keyboard charge cannot inherit pointer power",()=>{const f=fixture();assert.equal(f.state().power,.5);f.down("Space");assert.equal(f.state().power,0);assert.equal(f.state().spaceCharge,true)});
