import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createBall, rackBalls, type Ball } from "./physics.ts";
registerHooks({resolve(specifier,context,next){return next(specifier==="./physics"?"./physics.ts":specifier,context);}});
const { judge } = await import("./rules.ts");

const objectIds = Array.from({length:15}, (_,i)=>i+1).filter(id=>id!==8);
const mark = (balls: Ball[], id: number, potted: boolean) => { balls.find(b=>b.id===id)!.potted=potted; };

// This establishes reachability in the pure rule reducer, not physical shots:
// opening miss then foul/scratch pots leave each color down without assignment.
function openTableAfterFoulPots(ids: readonly number[]) {
  const oldRandom=Math.random;
  let balls: Ball[];
  try { Math.random=()=>.5; balls=rackBalls(); }
  finally { Math.random=oldRandom; }
  const breakVerdict=judge({isBreak:true,open:true,group:null,balls,firstHit:1,potted:[],cuePotted:false,railAfter:true});
  assert.equal(breakVerdict.foul,false);
  assert.equal(breakVerdict.assign,null);
  assert.equal(breakVerdict.continueTurn,false);
  assert.equal(breakVerdict.win,false);
  assert.equal(breakVerdict.loss,false);
  for(const id of ids){
    mark(balls,id,true);mark(balls,0,true);
    const verdict=judge({isBreak:false,open:true,group:null,balls,firstHit:id,potted:[id,0],cuePotted:true,railAfter:false});
    assert.equal(verdict.foul,true,"scratch makes the shot a foul");
    assert.equal(verdict.assign,null,"foul never assigns either group");
    assert.equal(verdict.continueTurn,false);
    assert.equal(verdict.win,false);
    assert.equal(verdict.loss,false);
    assert.equal(verdict.ballInHand,"anywhere");
    assert.ok(balls.find(b=>b.id===id)?.potted,"color remains pocketed");
    mark(balls,0,false); // incoming shooter places cue; no group assignment.
  }
  return balls;
}

test("a reachable unassigned table with only the eight remaining permits a legal final pot",()=>{
  const balls=openTableAfterFoulPots(objectIds);
  assert.deepEqual(balls.filter(b=>!b.potted).map(b=>b.id).sort((a,b)=>a-b),[0,8]);
  mark(balls,8,true);
  const snapshot=structuredClone(balls);
  const v=judge({isBreak:false,open:true,group:null,balls,firstHit:8,potted:[8],cuePotted:false,railAfter:false});
  assert.equal(v.win,true,"with every colored ball down, a legal last eight must win (even if no group was assigned)");
  assert.equal(v.loss,false);
  assert.equal(v.foul,false);
  assert.equal(v.assign,null);
  assert.equal(v.ballInHand,null);
  assert.equal(v.continueTurn,false);
  assert.deepEqual(balls,snapshot);
});

test("cleared open table: scratching with the eight still loses",()=>{
  const balls=openTableAfterFoulPots(objectIds);
  mark(balls,8,true);mark(balls,0,true);
  const v=judge({isBreak:false,open:true,group:null,balls,firstHit:8,potted:[8,0],cuePotted:true,railAfter:true});
  assert.equal(v.win,false);
  assert.equal(v.loss,true);
  assert.equal(v.foul,true,"the terminal result must not discard the cue scratch");
  assert.equal(v.ballInHand,null,"there is no incoming turn after a loss");
});

test("cleared open table: a miss does not earn a win; a wrong-call respotted eight stays live",()=>{
  const balls=openTableAfterFoulPots(objectIds);
  // Reducer receives credited pots after the existing called-pocket host policy.
  // This is not a test of host respot placement or the UI.
  const v=judge({isBreak:false,open:true,group:null,balls,firstHit:8,potted:[],cuePotted:false,railAfter:true});
  assert.equal(v.win,false);
  assert.equal(v.loss,false);
  assert.equal(v.foul,false);
  assert.equal(v.continueTurn,false);
  assert.equal(balls.find(b=>b.id===8)?.potted,false);
});

for(const cleared of ["solids","stripes"] as const) test("one exhausted group on open table remains a separate explicit sport-mode choice: "+cleared,()=>{
  const ids = objectIds.filter(id=>cleared==="solids"?id<=7:id>=9);
  const balls=openTableAfterFoulPots(ids);
  assert.ok(balls.some(b=>!b.potted&&b.id!==0&&b.id!==8));
  mark(balls,8,true);
  const v=judge({isBreak:false,open:true,group:null,balls,firstHit:8,potted:[8],cuePotted:false,railAfter:false});
  assert.equal(v.win,false,"do not silently auto-claim one group while colored balls remain");
  assert.equal(v.loss,true);
});

test("do not count the last colored ball potted in the same eight shot as cleared before the shot",()=>{
  const balls=openTableAfterFoulPots(objectIds.filter(id=>id!==1));
  mark(balls,1,true);mark(balls,8,true);
  const v=judge({isBreak:false,open:true,group:null,balls,firstHit:1,potted:[1,8],cuePotted:false,railAfter:false});
  assert.equal(v.win,false); assert.equal(v.loss,true);
});

test("keep the advertised club break-eight policy and ordinary assigned-group win",()=>{
  const balls=[createBall(0,0,0),createBall(8,.3,0),createBall(9,.6,0)];
  mark(balls,8,true);
  const base={balls,firstHit:8,potted:[8],cuePotted:false,railAfter:false};
  const b=judge({...base,isBreak:true,open:true,group:null});
  assert.equal(b.win,true,"existing Club break-eight rule is intentionally distinct");
  assert.equal(b.message,"Восьмёрка с разбоя");
  const v=judge({...base,isBreak:false,open:false,group:"solids"});
  assert.equal(v.win,true);
  assert.equal(v.loss,false);
});

for (const [firstHit, expectedFoul] of [[9, true], [1, false]] as const) {
  test(`Club: early eight, first hit ${firstHit}, independent foul = ${expectedFoul}`, () => {
    const balls = [0, 1, 8, 9].map((id, i) => createBall(id, i * .15, 0));
    mark(balls, 8, true);
    const v = judge({
      isBreak: false, open: false, group: "solids", balls,
      firstHit, potted: [8], cuePotted: false, railAfter: false,
    });
    assert.equal(v.loss, true);
    assert.equal(v.win, false);
    assert.equal(v.foul, expectedFoul);
    assert.equal(v.ballInHand, null);
    assert.equal(v.continueTurn, false);
    assert.equal(v.message, expectedFoul ? "Восьмёрка и фол" : "Восьмёрка раньше времени");
  });
}
