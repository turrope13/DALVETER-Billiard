/** Test-only production view callback harness. No DOM, WebGL, actual worker, or user profile.
 * The view callbacks, rules, 240 Hz stepping, store and worker protocol are real.
 */
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { releaseLostShadow } from "./menu-quality.ts";
import * as physics from "./physics.ts";
import * as nine from "./nine.ts";
import * as hotseat from "./hotseat.ts";
import { GraphicsPause, guardControls, pauseDecision } from "./context-pause.ts";
import { SafetyWorkerClient } from "./ai-safety-client.ts";
import { runSafetyRequest, type SafetyRequest, type SafetyReply } from "./ai-safety-protocol.ts";
import type { EightGuardRequest, EightGuardReply } from "./ai-eight-guard-protocol.ts";
import { chooseShotDetailed } from "./ai.ts";
import { prepareRivalShotWithEightGuard as prepareRivalShot, type GuardAwarePreparation } from "./rival-prepare.ts";
import { applyCue as playCue } from "./cue-stats.ts";
import { canReplayFrom, recordFrame } from "./replay.ts";
import { Quaternion } from "three";
import { RACK_MARK_QUATERNION } from "./ball-appearance.ts";
registerHooks({resolve(specifier,context,next){return next(specifier==="./physics"?"./physics.ts":specifier,context);}});
const { judge } = await import("./rules.ts");
const { creditClubPots, pocketAt, CALL_POCKETS } = await import("./callshot.ts");
const { runEightGuardRequest } = await import("./ai-eight-guard.ts");
const { pocketName } = await import("./names.ts");
const { useGame, STAKE, tableApi } = await import("./store.ts");
const source=readFileSync(new URL("./view.ts",import.meta.url),"utf8");
const chunk=(a:string,b:string)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,[a,b].join(" -> "));return source.slice(i,j)};
const publisher=stripTypeScriptTypes(chunk("  function publish(","  function tablePoint("));
const engine=stripTypeScriptTypes(chunk("  function endMatch(","  function onKeyDown("));
const pointer=stripTypeScriptTypes(chunk("  function onPointerDown(","  canvas.addEventListener(\"pointerdown\""));
const frame=chunk('    if (phase === "stroke") tickStroke(dt);','    if (phase === "replay") {');
const recovery=stripTypeScriptTypes(chunk("  function pauseGraphics()",'  canvas.addEventListener("webglcontextlost"'));
type Task={id:number,at:number,fn:()=>void};
type Plan=NonNullable<ReturnType<typeof chooseShotDetailed>>;
export type LogRow={shooter:"you"|"rival";firstHit:number|null;potted:number[];potLocations:{id:number;pocket:number}[];called:number|null;liveAfterRaw:number[];group:"solids"|"stripes"|null;railAfter:boolean;credited:number[];foul:string|null;afterTurn:string;afterPhase:string;winner:boolean|null;ticks:number;rawBalls:physics.Ball[];afterBalls:physics.Ball[];openBefore:boolean;breakBefore:boolean;cuePotted:boolean};
class Clock {
 now=0;
 private serial=0;
 tasks=new Map<number,Task>();
 set=(fn:()=>void,delay=0)=>{const id=++this.serial;this.tasks.set(id,{id,at:this.now+delay,fn});return id};
 clear=(id:unknown)=>this.tasks.delete(id as number);
 next=()=>{const task=[...this.tasks.values()].sort((a,b)=>a.at-b.at||a.id-b.id)[0];if(!task)return false;this.now=task.at;this.tasks.delete(task.id);task.fn();return true};
}
type WorkerPolicy="respond"|"timeout"|"hold";
export function makeHarness(opts:{callPocket?:boolean;policy?:WorkerPolicy;difficulty?:"soft"|"club"|"sharp";forcedRival?:GuardAwarePreparation}={}){
 const clock=new Clock(),initial=useGame.getInitialState();
 useGame.setState({...initial,callPocket:opts.callPocket??false,difficulty:opts.difficulty??"club",storageStatus:"session-only",stakeOn:false},true);
 const workerEvents:string[]=[];let policy=opts.policy??"respond";
 const workerJobs:{request:SafetyRequest|EightGuardRequest;reply:SafetyReply|EightGuardReply|null}[]=[];
 const strokeInputs:{id:number;angle:number;power:number;spin:number;follow:number}[]=[];
 const graphicsEvents:string[]=[];
 let nativeLost=false;
 const safetyClient=new SafetyWorkerClient(()=>{
  const worker={
   onmessage:null as Worker["onmessage"],onerror:null as Worker["onerror"],onmessageerror:null as Worker["onmessageerror"],
   postMessage(message:SafetyRequest|EightGuardRequest){
    workerEvents.push("post");
    const job= {request:structuredClone(message),reply:null as SafetyReply|EightGuardReply|null};
    workerJobs.push(job);
    if(policy!=="hold"){
      const notify=worker.onmessage,late=policy==="timeout";
      clock.set(()=>{
        workerEvents.push(late?"late":"reply");
        job.reply=runSafetyRequest(job.request)??runEightGuardRequest(job.request);
        notify?.call(worker as unknown as Worker,{data:job.reply} as MessageEvent);
      },late?400:3);
    }
   },
   terminate(){workerEvents.push("terminate")}
  };return worker as unknown as Worker
 },350,{set:clock.set,clear:clock.clear});
 // Rendering is still absent; represent the actual non-rendering quaternion API
 // invoked by production rack reset, rather than skipping any match callback.
 const mesh=()=>({visible:false,quaternion:new Quaternion()});
 const deps={
  ...physics,...nine,...hotseat,GraphicsPause,pauseDecision,guardControls,
  strike:(b:physics.Ball,a:number,p:number,s:number,f:number)=>{strokeInputs.push({id:b.id,angle:a,power:p,spin:s,follow:f});physics.strike(b,a,p,s,f)},
  releaseLostShadow,spot:{shadow:{map:null,mapPass:null,dispose(){}}},
  renderer:{getContext:()=>({isContextLost:()=>nativeLost}),render:()=>{}},
  setNativeLost:(b:boolean)=>{nativeLost=b},onGraphicsState:(s:string)=>graphicsEvents.push(s),
  judge,creditClubPots,pocketAt,pocketName,useGame,tableApi,STAKE,safetyClient,
  prepareRivalShot:opts.forcedRival?()=>opts.forcedRival!:prepareRivalShot,chooseShot:()=>null,
  playCue,recordFrame,canReplayFrom,window:{setTimeout:clock.set},performance:{now:()=>clock.now},
  requestAnimationFrame:(fn:()=>void)=>clock.set(fn,17),cancelAnimationFrame:clock.clear,
  CALL_POCKETS,rackMarkRotation:new Quaternion(...RACK_MARK_QUATERNION),
  ballMeshes:Array.from({length:16},mesh),shadowMeshes:Array.from({length:16},mesh),replayGhosts:Array.from({length:16},mesh),
  canvas:{setPointerCapture:()=>{},hasPointerCapture:()=>false,releasePointerCapture:()=>{}},
  tablePoint:(e:{x:number,z:number})=>e,document:{getElementById:()=>null}
 };
 type Runtime={
  snap():{phase:string;turn:"you"|"rival";mode:string;balls:physics.Ball[];open:boolean;yourGroup:"solids"|"stripes"|null;isBreak:boolean;called:number|null;kitchenOnly:boolean;shotTicks:number;life:number};
  logs:LogRow[];begin(next:"eight"|"nine"|"hotseat"):void;aim(plan:Plan["plan"],call:number|null):void;hand(point:{x:number;z:number}):void;tick():void;menu():void;ready():void;
  seedReplayTape():void;replay():void;lose():void;restore():void;resume():boolean;
  guardState():{graphics:string;angle:number;power:number;tapeFrames:number};
  fixture(balls:physics.Ball[],mode:"eight"|"nine"|"hotseat",group:"solids"|"stripes"|null,turn:"you"|"rival",go:boolean,fixtureSeat?:0|1):void;
 };
 const fn=new Function(...Object.keys(deps),`
let balls=[],phase="attract",mode=null,angle=0,power=0,cuePull=0,cueThrust=0,strokeT=0,strokePower=0,strokeSide=0,strokeFollow=0,spinSide=0,spinFollow=0,turn="you",open=true,yourGroup=null,isBreak=true,kitchenOnly=false,shot=makeTrack(),acc=0,shotTime=0,shotTicks=0,life=0,showCue=false,called=null,seat=0,groups=[null,null],passHand=null,strokeFromYou=true,dead=false,aimPocket=-1,undoSnap=null,tape=[],replayT=0,dailyShots=0,lastHit=0,lastCushion=0,lastPotted=0,spaceCharge=false,handX=0,handZ=0,dragging=false,pointerId=-1,pointerLife=-1,pointerPhase=null,origin=null,angle0=0,startHandX=0,startHandZ=0;
const graphics=new GraphicsPause();let pendingRival=null,strokeReducedMotion=true;const audio={unlock(){},cue(){},win(){},lose(){}},buzz=()=>{},clearTrails=()=>{},juiceFromShot=()=>{},resetKeyboard=()=>{},prefersReducedMotion=()=>true,dropping=new Map(),cueBall=()=>balls.find(b=>b.id===0),logs=[];
${publisher}
${engine}
${pointer}
// Actual native-loss and explicit-resume callbacks, with GPU-only operations
// stubbed. Physics remains driven by the same extracted fixed-step callback.
let layoutDirty=false,layoutPending=false,raf=0,clock=0,lastDpr=1,lensKey="",environmentTarget={texture:{}};const scene={},camera={},kitchenZone={visible:false};
const makeEnvironment=()=>({texture:{}}),releaseEnvironment=()=>{environmentTarget=null;scene.environment=null};
const refreshLayout=()=>{},syncBalls=()=>{},updateGuide=()=>{},placeCueVisual=()=>{},placeCamera=()=>{},frame=()=>{};
${recovery}
const actualFinish=finishShot;
finishShot=()=>{const shooter=turn,calledAtStrike=called,firstHit=shot.firstHit,potted=[...shot.potted],potLocations=balls.filter(b=>potted.includes(b.id)).map(b=>({id:b.id,pocket:pocketAt(b.x,b.z)})),liveAfterRaw=balls.filter(b=>!b.potted).map(b=>b.id),group=yourGroup,railAfter=shot.railAfter,ticks=shotTicks,rawBalls=balls.map(b=>({...b})),openBefore=open,breakBefore=isBreak,cuePotted=shot.cuePotted;actualFinish();logs.push({shooter,called:calledAtStrike,firstHit,potted,potLocations,liveAfterRaw,group,railAfter,credited:[...shot.potted],afterTurn:turn,afterPhase:phase,foul:useGame.getState().foulNotice,winner:useGame.getState().result?.win??null,ticks,rawBalls,afterBalls:balls.map(b=>({...b})),openBefore,breakBefore,cuePotted})};
function tick(){if(!graphics.running)return;const dt=1/60;${frame}}
function snap(){return {phase,turn,mode,balls:balls.map(b=>({...b})),open,yourGroup,isBreak,called,kitchenOnly,shotTicks,life}}
function tap(point){const event={...point,pointerId:1,isPrimary:true,button:0};onPointerDown(event);onPointerUp(event)}
function hand(point){if(phase!=="hand")throw Error("hand not expected");tap(point)}
function aim(plan,call){if(phase!=="aim"||turn!=="you")throw Error("not human aim");if(useGame.getState().callPocket&&(mode==="eight"||mode==="hotseat")&&call!==null)tap(CALL_POCKETS[call]); angle=plan.angle;tableApi.current.setPower(plan.power);tableApi.current.releaseShot()}
function fixture(table,m,g,t,go,fixtureSeat=0){begin(m);balls=table.map(b=>({...b}));isBreak=false;open=g===null;yourGroup=g;turn=t;seat=fixtureSeat;phase=t==="you"?"aim":"ai";publish("fixture","fixture");if(t==="rival"&&go){if(typeof planRival==="function")planRival(false,false);else scheduleRival(false,false)}}
return {snap,begin,logs,aim,hand,tick,fixture,ready:()=>tableApi.current.ready(),menu:()=>tableApi.current.backToMenu(),
  seedReplayTape:()=>{tape=[];recordFrame(tape,balls,0);recordFrame(tape,balls,1,true)},
  replay:()=>tableApi.current?.replay(),
  lose:()=>{setNativeLost(true);onContextLost({preventDefault(){}})},
  restore:()=>{setNativeLost(false);onContextRestored()},resume:resumeGraphics,
  guardState:()=>({graphics:graphics.state,angle,power,tapeFrames:tape.length})
};
`);
 const rt=fn(...Object.values(deps)) as Runtime;
 const settle=async()=>{
  for(let guard=0;guard<20000;guard++){
   const s=rt.snap();if(s.phase==="aim"||s.phase==="hand"||s.phase==="over"||s.phase==="attract")return;
   if(s.phase==="ai"){
    if(!clock.next()){await Promise.resolve();if(!clock.next())throw Error("AI queue emptied");}
    await Promise.resolve();
   }else if(s.phase==="stroke"||s.phase==="shot"){rt.tick();}
   else throw Error("unexpected phase "+s.phase);
  }throw Error("phase/shot budget exhausted");
 };
 const playHuman=async(plan:Plan["plan"],call:number|null=null)=>{const s=rt.snap();if(s.phase==="hand"){assert.ok(plan.place);assert.ok(physics.canPlace(s.balls,plan.place.x,plan.place.z,s.kitchenOnly));rt.hand(plan.place);assert.equal(rt.snap().phase,"aim");}rt.aim(plan,call);assert.equal(rt.snap().phase,"stroke");await settle();};
 return {rt,settle,playHuman,clock,workerEvents,workerJobs,strokeInputs,graphicsEvents,policy:(p:WorkerPolicy)=>{policy=p},store:useGame,chooseShotDetailed,callPocketAt:pocketAt,pockets:CALL_POCKETS};
}
export function seeded(seed:number){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/2**32}}
