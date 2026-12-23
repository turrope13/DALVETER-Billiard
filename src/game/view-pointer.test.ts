import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import test from "node:test";
registerHooks({resolve(specifier, context, next) {
  return next(specifier === "./physics" ? "./physics.ts" : specifier, context);
}});
const { pocketAt, CALL_POCKETS } = await import("./callshot.ts");

// Execute the actual local handlers in a deterministic fixture, with no renderer or browser.
// This is an event-handler regression, not DOM/WebGL/device acceptance.
const source = readFileSync(new URL("./view.ts", import.meta.url), "utf8");
function between(start: string, end: string) {
  const a = source.indexOf(start), b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, `handler source boundary: ${start}`);
  return source.slice(a,b);
}
function fixture(initialPhase: "hand" | "aim", mode="eight", callPocket=true) {
  const declarations = between("  const keys = new Set<string>();", "  const raycaster =");
  const handlers = between("  function onPointerDown(", "  window.addEventListener(\"keydown\"");
  const body = `
    const graphics = {running:true};
    let phase = initialPhase, turn = 'you', life = 1, angle = 0.3, showCue = false, called = -1;
    const cue = {x:-0.5,z:0}; const balls = [cue]; let published=0;
    const registered = new Map(), captures = new Set();
    const canvas = {setPointerCapture:id=>captures.add(id),hasPointerCapture:id=>captures.has(id),releasePointerCapture:id=>captures.delete(id),addEventListener:(name,fn)=>registered.set(name,fn)};
    const audio = {unlock(){}}; const kitchenOnly = false;
    const tablePoint=e=>({x:e.x,z:e.z}); const cueBall=()=>cue;
    const canPlace=(_balls,x,z)=>Number.isFinite(x)&&Number.isFinite(z);
    const useGame={getState:()=>({callPocket})}; const pocketName=()=> 'pocket';
    const publish=()=>published++;
    ${declarations}
    handX=cue.x; handZ=cue.z;
    ${handlers}
    return {send(name,id,x,z,primary=true){registered.get(name)?.({pointerId:id,x,z,isPrimary:primary,button:0})},state(){return {phase,turn,angle,called,published,x:cue.x,z:cue.z}},newLife(){life++;cue.x=-.6;cue.z=.1;phase='hand';}};
  `;
  return new Function("initialPhase", "mode", "callPocket", "pocketAt", stripTypeScriptTypes(`function run(initialPhase) { ${body} }`) + "\nreturn run(initialPhase);")(initialPhase, mode, callPocket, pocketAt) as {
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

const touch=(f:ReturnType<typeof fixture>,name:string,id:number,p:{x:number;z:number},primary=true)=>f.send(name,id,p.x,p.z,primary);
const dragAngle=(dx:number,dz:number)=>.3+(-dx*Math.sin(.3)+dz*Math.cos(.3))*1.15;
for(const mode of ["eight","hotseat"]){
  test(mode+": deliberate short tap selects pocket 0 without aiming",()=>{
    const f=fixture("aim",mode),p=CALL_POCKETS[0]!;
    touch(f,"pointerdown",1,p);touch(f,"pointerup",1,p);
    const s=f.state();assert.equal(s.called,0);assert.equal(s.published,1);assert.equal(s.angle,.3);
  });
  test(mode+": long drag to a different pocket changes aim, never the existing call",()=>{
    const f=fixture("aim",mode),previous=CALL_POCKETS[5]!,target=CALL_POCKETS[0]!;
    touch(f,"pointerdown",1,previous);touch(f,"pointerup",1,previous);assert.equal(f.state().called,5);
    f.send("pointerdown",2,0,0);touch(f,"pointermove",2,target);touch(f,"pointerup",2,target);
    const s=f.state();assert.equal(s.called,5,"aim drag replaced the announced pocket");
    assert.equal(s.published,1);assert.ok(Math.abs(s.angle-dragAngle(target.x,target.z))<1e-12);
  });
}
test("a long excursion returning to the pocket cannot be reclassified as a tap",()=>{
  const f=fixture("aim"),p=CALL_POCKETS[2]!,end={x:p.x+.01,z:p.z-.01};
  touch(f,"pointerdown",1,p);f.send("pointermove",1,p.x+.4,p.z-.3);touch(f,"pointerup",1,end);
  const s=f.state();assert.equal(s.called,-1);assert.equal(s.published,0);assert.ok(Math.abs(s.angle-dragAngle(.01,-.01))<1e-12);
});
test("long release with no intermediate move event still aims and never calls",()=>{
  const f=fixture("aim"),p=CALL_POCKETS[4]!;
  f.send("pointerdown",1,0,0);touch(f,"pointerup",1,p);
  const s=f.state();assert.equal(s.called,-1);assert.equal(s.published,0);assert.ok(Math.abs(s.angle-dragAngle(p.x,p.z))<1e-12);
});
test("small jitter in an intentional pocket tap keeps the original heading",()=>{
  const f=fixture("aim"),p=CALL_POCKETS[1]!,end={x:p.x-.01,z:p.z+.015};
  touch(f,"pointerdown",1,p);touch(f,"pointermove",1,end);touch(f,"pointerup",1,end);
  const s=f.state();assert.equal(s.called,1);assert.equal(s.published,1);assert.equal(s.angle,.3);
});
test("ordinary short table tap still aims; optional call off and nine-ball do not select a pocket",()=>{
  const f=fixture("aim");f.send("pointerdown",1,.2,.3);f.send("pointerup",1,.2,.3);
  assert.equal(f.state().called,-1);assert.equal(f.state().angle,Math.atan2(.3,.7));
  for(const [mode,enabled] of [["eight",false],["nine",true]] as const){
    const g=fixture("aim",mode,enabled),p=CALL_POCKETS[5]!;
    touch(g,"pointerdown",1,p);touch(g,"pointerup",1,p);
    assert.equal(g.state().called,-1);assert.equal(g.state().published,0);
    assert.equal(g.state().angle,Math.atan2(p.z,p.x+.5));
  }
});
test("cancelled long gesture preserves the previous call; stale release cannot overwrite it",()=>{
  const f=fixture("aim"),p=CALL_POCKETS[3]!,other=CALL_POCKETS[0]!;
  touch(f,"pointerdown",1,p);touch(f,"pointerup",1,p);
  f.send("pointerdown",2,0,0);touch(f,"pointermove",2,other);touch(f,"pointercancel",2,other);touch(f,"pointerup",2,other);
  let s=f.state();assert.equal(s.called,3);assert.equal(s.published,1);assert.equal(s.angle,.3);
  touch(f,"pointerdown",3,other);f.newLife();touch(f,"pointerup",3,other);
  s=f.state();assert.equal(s.called,3);assert.equal(s.published,1);assert.equal(s.phase,"hand");
});
test("secondary pointer cannot convert a deliberate owner tap into a drag",()=>{
  const f=fixture("aim"),p=CALL_POCKETS[5]!;
  touch(f,"pointerdown",1,p);f.send("pointerdown",2,0,0,false);f.send("pointermove",2,.5,-.4,false);f.send("pointerup",2,.5,-.4,false);
  touch(f,"pointerup",1,p);assert.equal(f.state().called,5);assert.equal(f.state().published,1);
});
