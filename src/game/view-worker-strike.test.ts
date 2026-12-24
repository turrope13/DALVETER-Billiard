import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createBall, makeTrack, moving, step, strike, type Ball } from "./physics.ts";
import { runSafetyRequest } from "./ai-safety-protocol.ts";
import { judgeNine } from "./nine.ts";
import { recordFrame, type ReplayFrame } from "./replay.ts";

const source = readFileSync(new URL("./view.ts", import.meta.url), "utf8");
const first = source.indexOf("  function beginStroke(");
const last = source.indexOf("  function begin(next:", first);
assert.ok(first >= 0 && last > first);
const callbacks = stripTypeScriptTypes(source.slice(first, last));

for (const level of ["soft", "club", "sharp"] as const) {
  test("actual rival aim→beginStroke→tickStroke replays the exact worker angle, power and tape: " + level, async () => {
    const start = () => [createBall(0,-.8,0), createBall(1,.6,0), createBall(2,-.4,0), createBall(9,.7,.25)];
    const balls = start(), reply = runSafetyRequest({ type: "search", id: 1, balls, level });
    assert.ok(reply?.type === "result" && reply.result.status === "found");
    const plan = reply.result.plan;
    // Unbounded human rotation can leave the visual angle many turns from the worker's angle.
    // The animation may use the shortest wrap; the final strike must use the exact simulated input.
    const input: number[][] = [], virtual = new Function("balls", "plan", "strike", "makeTrack", "recordFrame", `
const graphics={running:true}, renderer={getContext:()=>({isContextLost:()=>false})};let pendingRival=null;
let phase="ai", turn="rival", life=1, dead=false, mode="nine", open=true, yourGroup=null, called=null;
let angle=Math.PI*5,power=0,showCue=false,strokeT=0,strokePower=0,strokeSide=0,strokeFollow=0,strokeFromYou=true;
let spinSide=.8,spinFollow=-.2,cueThrust=0,cuePull=0,shot,shotTicks=0,tape=[],acc=0,shotTime=0;
let lastHit=0,lastCushion=0,lastPotted=0,aimPocket=0,undoSnap=null,dailyShots=0;
let strokeReducedMotion=false;const prefersReducedMotion=()=>false, clearTrails=()=>{}, publish=()=>{}, audio={cue(){}},buzz=()=>{};
const useGame={getState:()=>({difficulty:"club"})}, lowestUp=()=>1,cueBall=()=>balls[0];
const requestAnimationFrame=fn=>frames.push(fn), window={setTimeout:fn=>timers.push(fn)}, performance={now:()=>clock};
const prepareRivalShot=()=>({kind:"search",balls,level:"club",fallback:plan});
const safetyClient={search:()=>Promise.resolve({requestId:1,plan}),isLatest:id=>id===1};
const timers=[],frames=[];let clock=0;
${callbacks}
return async()=>{scheduleRival(false,false);timers.shift()();await Promise.resolve();
clock=680;frames.shift()();timers.shift()();tickStroke(.3);return {phase,shot,tape};};`)(balls, plan,
      (b: Ball, a: number, p: number, s: number, f: number) => { input.push([a,p,s,f]); strike(b,a,p,s,f); }, makeTrack, recordFrame);
    const actual = await virtual();
    assert.equal(actual.phase, "shot");
    assert.deepEqual(input, [[plan.angle, plan.power, 0, 0]]);
    const expectedBalls = start(), expectedShot = makeTrack(), expectedTape: ReplayFrame[] = [];
    strike(expectedBalls[0]!, plan.angle, plan.power, 0, 0);
    recordFrame(expectedTape, expectedBalls, 0);
    let stopped = false;
    for (let tick = 1; tick <= 1440; tick++) {
      const both = [step(balls,1/240,actual.shot), step(expectedBalls,1/240,expectedShot)];
      assert.equal(both[0], both[1]); recordFrame(actual.tape, balls, tick); recordFrame(expectedTape, expectedBalls, tick);
      if (both[0] && !moving(balls)) {
        recordFrame(actual.tape,balls,tick,true);recordFrame(expectedTape,expectedBalls,tick,true); stopped=true;break;
      }
    }
    assert.ok(stopped);assert.deepEqual(actual.tape, expectedTape); assert.deepEqual(actual.shot, expectedShot);
    const verdict = judgeNine({balls,...actual.shot});
    assert.equal(actual.shot.firstHit, 1); assert.equal(verdict.foul, false);
    assert.equal(verdict.continueTurn,false); assert.equal(verdict.win,false);
  });
}
