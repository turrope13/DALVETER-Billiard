import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { overviewFrame, eyeShift } from "./camera-frame.ts";
import { BALL_R, TABLE_L, TABLE_W } from "./physics.ts";

// Actual production geometry functions with a fake DOM and a renderer call ledger.
// Native Chromium recovery + real touch gates remain separate.
const src=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const first=src.indexOf("  function refreshLayout("),last=src.indexOf("  for(const name",first);
assert.ok(first>=0&&last>first);
const methods=stripTypeScriptTypes(src.slice(first,last));

function fixture() {
  const script=`
    let dead=false,geometryKey="",layoutDirty=true,layoutPending=true,screenW=0,screenH=0,lastDpr=0,lensKey="",area,eyeOffset;
    let physicalLost=false,contextChecks=0,readCount=0,cancels=0,keyCancels=0,dispatches=0,pauseCalls=0;
    let hudBottom=90;
    const sizes=[],pixelRatios=[],camera={fov:0},lens=[],graphics={running:true,state:"running"};
    const renderer={getContext:()=>({isContextLost:()=>{contextChecks++;return physicalLost}}),setPixelRatio:r=>pixelRatios.push(r),setSize:(w,h)=>sizes.push([w,h])};
    const canvas={clientWidth:390,clientHeight:844,getBoundingClientRect:()=>{readCount++;return {left:0,top:0,right:canvas.clientWidth,bottom:canvas.clientHeight}}};
    const hud={getBoundingClientRect:()=>{readCount++;return {left:8,right:382,top:4,bottom:hudBottom,width:374,height:hudBottom-4}}};
    const navigator={hardwareConcurrency:8},window={devicePixelRatio:1};
    const getComputedStyle=()=>({visibility:"visible"});const watched=new Set(),ro={observe(){},unobserve(){}};
    const surface={querySelectorAll:()=>[hud],dispatchEvent:e=>{if(e.type==="dv-camera-layout")dispatches++}};
    camera.setViewOffset=(...a)=>lens.push(a);
    const qualitySession=null; // legacy layout without an explicit menu choice
    const qualityFor=()=>1,pixelRatioCap=(_q,r)=>r;
    const cancelCanvasGesture=()=>cancels++,resetKeyboard=()=>keyCancels++,pauseGraphics=()=>{pauseCalls++;graphics.running=false};const isUiTarget=()=>false;
    const KeyboardEvent=class {};
    ${methods}
    return {read:()=>({contextChecks,readCount,sizes:[...sizes],pixelRatios:[...pixelRatios],cancels,keyCancels,dispatches,layoutDirty,layoutPending,pauseCalls,screenW,screenH,area,lens:[...lens]}),
      refreshLayout,setLens,inputGeometry,resize:(w,h)=>{canvas.clientWidth=w;canvas.clientHeight=h;layoutDirty=true},hud:(b)=>{hudBottom=b;layoutDirty=true},
      pause:(lost)=>{graphics.running=false;graphics.state=lost?"lost":"restore-ready";physicalLost=lost},
      resume:()=>{graphics.running=true;graphics.state="running";layoutPending=false},physicalLoss:()=>{physicalLost=true}};
  `;
  return new Function("overviewFrame","eyeShift","BALL_R","TABLE_L","TABLE_W",script)(overviewFrame,eyeShift,BALL_R,TABLE_L,TABLE_W);
}
test("native-lost and restore-ready layout invalidation never accesses renderer or DOM via ordinary refresh",()=>{
  const f=fixture();f.refreshLayout();const initial=f.read();
  f.pause(true);f.resize(568,320);f.refreshLayout(true);f.inputGeometry({type:"pointerup"});
  assert.equal(f.read().readCount,initial.readCount);assert.deepEqual(f.read().sizes,initial.sizes);
  f.pause(false);f.hud(120);f.refreshLayout();f.inputGeometry({type:"keyup"});
  assert.equal(f.read().readCount,initial.readCount);assert.equal(f.read().cancels,0);assert.equal(f.read().layoutDirty,true);
  f.refreshLayout(true,true);
  assert.deepEqual(f.read().sizes,[[390,844],[568,320]]);assert.equal(f.read().cancels,0);assert.equal(f.read().dispatches,0);
  assert.equal(f.read().layoutPending,true);
});
test("ordinary changed HUD rolls back all accepted input, repeated geometry and gauge updates do not",()=>{
  const f=fixture();f.refreshLayout();f.resume();f.refreshLayout(true);
  assert.equal(f.read().cancels,0);f.hud(120);f.refreshLayout();
  assert.equal(f.read().cancels,1);assert.equal(f.read().keyCancels,1);assert.equal(f.read().dispatches,1);
  f.refreshLayout(true);assert.equal(f.read().cancels,1);assert.equal(f.read().layoutPending,true);
  const a=f.read().area;f.setLens(a.fov,a.shiftX,a.shiftY);f.setLens(a.fov,a.shiftX,a.shiftY);assert.equal(f.read().lens.length,1);
});
test("native context loss detected synchronously on trusted input invalidates graphics before any geometry access",()=>{
  const f=fixture();f.refreshLayout();f.resume();const before=f.read();f.physicalLoss();f.inputGeometry({type:"pointerup"});
  assert.equal(f.read().readCount,before.readCount);assert.equal(f.read().pauseCalls,1);assert.equal(f.read().cancels,0);
});

test("two clean layout refreshes per frame do not poll native WebGL; dirty lost layout remains pending",()=>{
  const f=fixture();f.refreshLayout();const initial=f.read();
  for(let frame=0;frame<24;frame++){f.refreshLayout();f.refreshLayout();}
  assert.equal(f.read().contextChecks,initial.contextChecks);
  assert.equal(f.read().readCount,initial.readCount);
  f.physicalLoss();f.resize(568,320);f.refreshLayout();
  assert.equal(f.read().contextChecks,initial.contextChecks+1);
  assert.equal(f.read().readCount,initial.readCount);
  assert.equal(f.read().layoutDirty,true);
});
