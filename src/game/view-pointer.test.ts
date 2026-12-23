import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

// Execute the actual local handlers in a deterministic fixture, with no renderer or browser.
// This is an event-handler regression, not DOM/WebGL/device acceptance.
const source = readFileSync(new URL("./view.ts", import.meta.url), "utf8");
function between(start: string, end: string) {
  const a = source.indexOf(start), b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, `handler source boundary: ${start}`);
  return source.slice(a,b);
}
function fixture(initialPhase: "hand" | "aim") {
  const declarations = between("  const keys = new Set<string>();", "  const raycaster =");
  const handlers = between("  function onPointerDown(", "  window.addEventListener(\"keydown\"");
  const body = `
    let phase = initialPhase, turn = 'you', life = 1, angle = 0.3, showCue = false, called = -1;
    const cue = {x:-0.5,z:0}; const balls = [cue]; let published=0;
    const registered = new Map(), captures = new Set();
    const canvas = {setPointerCapture:id=>captures.add(id),hasPointerCapture:id=>captures.has(id),releasePointerCapture:id=>captures.delete(id),addEventListener:(name,fn)=>registered.set(name,fn)};
    const audio = {unlock(){}}; const kitchenOnly = false, mode='eight';
    const tablePoint=e=>({x:e.x,z:e.z}); const cueBall=()=>cue;
    const canPlace=(_balls,x,z)=>Number.isFinite(x)&&Number.isFinite(z);
    const useGame={getState:()=>({callPocket:true})}; const pocketAt=()=>4; const pocketName=()=> 'pocket';
    const publish=()=>published++;
    ${declarations}
    handX=cue.x; handZ=cue.z;
    ${handlers}
    return {send(name,id,x,z,primary=true){registered.get(name)?.({pointerId:id,x,z,isPrimary:primary,button:0})},state(){return {phase,turn,angle,called,published,x:cue.x,z:cue.z}},newLife(){life++;cue.x=-.6;cue.z=.1;phase='hand';}};
  `;
  return new Function("initialPhase", stripTypeScriptTypes(`function run(initialPhase) { ${body} }`) + "\nreturn run(initialPhase);")(initialPhase) as {
    send(name:string,id:number,x:number,z:number,primary?:boolean):void;
    state():{phase:string;angle:number;called:number;published:number;x:number;z:number};
    newLife():void;
  };
}

test("cancelled hand gesture never confirms a placement or publishes a turn", () => {
  const f=fixture("hand"); f.send("pointerdown",1,-.3,0.1); f.send("pointermove",1,-.2,0.15); f.send("pointercancel",1,-.2,0.15);
  const s=f.state();assert.equal(s.phase,"hand");assert.equal(s.published,0);assert.equal(s.x,-0.5);assert.equal(s.z,0);
});
test("cancelled aim gesture neither calls a pocket nor changes final heading", () => {
  const f=fixture("aim");f.send("pointerdown",1,0,0);f.send("pointermove",1,0.2,0.3);f.send("pointercancel",1,0.2,0.3);
  const s=f.state();assert.equal(s.called,-1);assert.equal(s.published,0);assert.equal(s.angle,0.3);
});
test("secondary pointer cannot finish the owner's hand gesture", () => {
  const f=fixture("hand");f.send("pointerdown",1,-.3,0.1);f.send("pointerdown",2,-.1,.2,false);f.send("pointerup",2,-.1,.2,false);
  assert.equal(f.state().phase,"hand");f.send("pointerup",1,-.3,0.1);assert.equal(f.state().phase,"aim");
});
test("a pointer released after a new game cannot confirm its placement", () => {
  const f=fixture("hand");f.send("pointerdown",1,-.3,0.1);f.newLife();f.send("pointerup",1,-.2,.25);
  const s=f.state();assert.equal(s.phase,"hand");assert.equal(s.x,-.6);assert.equal(s.z,.1);
});
