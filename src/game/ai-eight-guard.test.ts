import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {createBall, type Ball} from "./physics.ts";
import {prepareRivalShot, prepareRivalShotWithEightGuard} from "./rival-prepare.ts";
import {SafetyWorkerClient, createBrowserSafetyClient} from "./ai-safety-client.ts";
import {type EightGuardRequest, type EightPlan, matchingEightReply} from "./ai-eight-guard-protocol.ts";
import { runSafetyRequest } from "./ai-safety-protocol.ts";
registerHooks({resolve(s,c,n){return n(s==="./physics"?"./physics.ts":s,c);}});
const {compareEightFallback,runEightGuardRequest}=await import("./ai-eight-guard.ts");

// Independent frozen C9 adverse-plan receipt; no externally injected game state.
const adverse = [
  { i: 1694, g: "solids", seed: 3997588315, positions: [
    [0, -0.44435288346139723, 0.45901192728430035],
    [1, -0.6231555038830267, -0.43952432354912163],
    [2, -0.2847699637059123, 0.3378237240575254],
    [3, 0.8969086880912075, -0.43163507360965014],
    [4, 0.5439065011451022, 0.07106637127697468],
    [5, -0.14140437215100976, -0.1938141115382314],
    [8, 0.8477292036055588, -0.49839617749676113],
    [9, 1.0302997434861028, 0.31937113910913467],
    [10, 0.21837430797750135, -0.4934187441505492],
    [11, 0.367049124930054, -0.4722704710252583],
    [12, -0.42673571339109917, 0.35089250061661004],
    [13, -0.1908404679736123, 0.3441225178539753],
    [14, -0.7100623923819513, 0.33712940653786067],
    [15, -0.29428128772415224, -0.052380849979817866],
  ],
  base: {"kind":"ready","plan":{"angle":-1.7632028408886757,"power":0.40280000000000005,"place":null},"calledPocket":0},
  candidate: {"kind":"ready","plan":{"angle":-0.6454729274439618,"power":0.40280000000000005,"place":null},"calledPocket":5},
  },
  { i: 2943, g: "stripes", seed: 1023425150, positions: [
    [0, 1.0893364890415222, 0.3999245490669273],
    [9, 0.4954403870855459, 0.11408156082034111],
    [10, -1.0813542215630414, -0.3175993713573553],
    [11, 1.0853740416646005, 0.11118272373452784],
    [8, 1.0775007825076581, -0.36743198202224453],
    [1, -0.5502309152157978, -0.19681579304859043],
    [2, -0.9449666075175628, 0.5283206685941667],
    [3, 0.9032189601100983, 0.3206959392130375],
    [4, -1.079841059991345, 0.2483970594406128],
    [5, 0.3083589321468026, 0.2091444055363536],
    [6, 0.41625996611546734, -0.4681120655871928],
    [7, -0.8525023545837032, -0.5173988869227469],
  ],
  base: {"kind":"ready","plan":{"angle":-2.6988413313217445,"power":0.40280000000000005,"place":null},"calledPocket":5},
  candidate: {"kind":"ready","plan":{"angle":-1.5903443853033494,"power":0.40280000000000005,"place":null},"calledPocket":3},
  },
] as const;
const safe=()=>[
  createBall(0,.7344828642485663,.4088148382492364),
  createBall(1,-.3932831367244944,-.12176938644610348),
  createBall(2,-1.0213881171355024,.30601337321102623),
  createBall(8,-.14913528259377926,-.3102727297041566),
  createBall(11,-.032041483498178425,.01641815801151097),
];
function xorshift(seed:number){let s=seed>>>0||1;return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296;};}
function withRandom<T>(rng:()=>number,fn:()=>T){const old=Math.random;let samples=0;Math.random=()=>{samples++;return rng()};try{return {value:fn(),samples};}finally{Math.random=old;}}
function prep(balls:Ball[], group:"solids"|"stripes",rng:()=>number=()=>.5){
 const result=withRandom(rng,()=>prepareRivalShotWithEightGuard(balls,group,false,false,false,"sharp",false));
 assert.equal(result.value.kind,"guard-eight");
 assert.equal(result.samples,2,"exact original fallback and sharp RNG draw count");
 return result.value;
}
type GuardPrep=ReturnType<typeof prep>;
function request(p:GuardPrep,id=1):EightGuardRequest {
 return {type:"compare-eight",id,balls:p.balls,group:p.group,original:p.original,alternative:p.alternative};
}
function ready(p:EightPlan){return {kind:"ready",...p};}

test("guard opt-in prepares exact original and alternative with one shared RNG stream; legacy remains unchanged",()=>{
 const balls=safe(),snap=structuredClone(balls);
 const original=withRandom(()=>.5,()=>prepareRivalShot(balls,"solids",false,false,false,"sharp",false));
 const guarded=prep(balls,"solids");
 assert.equal(original.samples,2);assert.deepEqual(ready(guarded.original),original.value);
 assert.equal(guarded.original.calledPocket,4);assert.equal(guarded.alternative.calledPocket,2);
 assert.equal(guarded.original.plan.power,.38*1.06);assert.equal(guarded.alternative.plan.power,guarded.original.plan.power);
 assert.notEqual(guarded.original.plan.angle,guarded.alternative.plan.angle);
 assert.deepEqual(balls,snap);assert.notEqual(guarded.balls,balls);assert.notEqual(guarded.balls[0],balls[0]);
 for(const level of ["soft","club"] as const){
  const legacy=withRandom(()=>.5,()=>prepareRivalShot(balls,"solids",false,false,false,level,false));
  const guard=withRandom(()=>.5,()=>prepareRivalShotWithEightGuard(balls,"solids",false,false,false,level,false));
  assert.deepEqual(guard,legacy);
 }
});
test("guard opt-in preserves direct, open, ball-in-hand, moving and nine-ball preparations",()=>{
 const direct=[createBall(0,-.5,0),createBall(1,0,.2),createBall(2,.2,-.3),createBall(8,.8,.2)];
 const moving=safe();moving[0]!.vx=.1;
 const cases=[
  {balls:direct,group:"solids",open:false,hand:false,nine:false,only:undefined},
  {balls:safe(),group:null,open:true,hand:false,nine:false,only:undefined},
  {balls:safe(),group:"solids",open:false,hand:true,nine:false,only:undefined},
  {balls:moving,group:"solids",open:false,hand:false,nine:false,only:undefined},
  {balls:[createBall(0,-.8,0),createBall(1,.6,0),createBall(2,-.4,0),createBall(9,.7,.25)],group:null,open:true,hand:false,nine:true,only:1}
 ] as const;
 for(const c of cases){
  const a=withRandom(()=>.5,()=>prepareRivalShot(c.balls.slice(),c.group,c.open,c.hand,false,"sharp",c.nine,c.only));
  const b=withRandom(()=>.5,()=>prepareRivalShotWithEightGuard(c.balls.slice(),c.group,c.open,c.hand,false,"sharp",c.nine,c.only));assert.deepEqual(a,b);
 }
});
test("strict worker validates the actual safe prepared pair without RNG, no mutation",()=>{
 const p=prep(safe(),"solids"),q=request(p),before=structuredClone(q);
 const result=withRandom(()=>{throw Error("worker must not reshape or draw RNG");},()=>runEightGuardRequest(q));
 assert.equal(result.samples,0);assert.equal(result.value?.type,"eight-result");
 assert.equal(result.value.result.status,"accept");assert.equal(result.value.result.attempts,2);assert.ok(result.value.result.ticks<=1200);
 assert.deepEqual(q,before);
 const budget=compareEightFallback(p.balls,p.group,p.original,p.alternative,{ticks:1,ticksPerTrial:1});
 assert.deepEqual(budget,{status:"budget",attempts:1,ticks:1});
});
for(const f of adverse)test("strict worker rejects independent early-eight-loss alternative "+f.i,()=>{
 const balls=f.positions.map(([id,x,z])=>createBall(id,x,z));
 const p=prep(balls,f.g,xorshift(f.seed));
 assert.deepEqual(ready(p.original),f.base);assert.deepEqual(ready(p.alternative),f.candidate);
 const result=runEightGuardRequest(request(p));
 assert.equal(result?.type,"eight-result");assert.equal(result.result.status,"reject");assert.equal(result.result.attempts,2);
 assert.ok(result.result.ticks<=1200);
});
test("worker fails closed on malformed request or non-settled table",()=>{
 const p=prep(safe(),"solids"),q=request(p);
 assert.equal(runEightGuardRequest({...q,type:"search"}),null);
 assert.equal(runEightGuardRequest({...q,id:0}),null);
 for(const malformed of [
  {...q,group:"other"},{...q,balls:[...q.balls,q.balls[0]]},
  {...q,original:{...q.original,calledPocket:-1}},
  {...q,alternative:{...q.alternative,plan:{...q.alternative.plan,angle:NaN}}},
  {...q,alternative:{...q.alternative,plan:{...q.alternative.plan,place:{x:0,z:0}}}},
  {...q,alternative:{...q.alternative,plan:{...q.alternative.plan,power:1}}}
 ])assert.deepEqual(runEightGuardRequest(malformed),{type:"error",id:1});
 const unsettled=request(p);unsettled.balls=structuredClone(unsettled.balls);unsettled.balls[0]!.vx=.1;
 const reply=runEightGuardRequest(unsettled);assert.equal(reply?.type,"eight-result");assert.equal(reply.result.status,"not-ready");
 for(const bad of [
  {type:"eight-result",id:1,result:{status:"accept",attempts:1,ticks:1}},
  {type:"eight-result",id:1,result:{status:"accept",attempts:2,ticks:1201}},
  {type:"eight-result",id:1,result:{status:"accept",attempts:2,ticks:100,plan:{angle:1,power:1,place:null}}},
  {type:"result",id:1,result:{status:"found",attempts:1,ticks:1,plan:p.alternative.plan}}
 ])assert.equal(matchingEightReply(bad,1),"malformed");
 assert.equal(matchingEightReply({type:"eight-result",id:2,result:{status:"accept",attempts:2,ticks:100}},1),null);
});

class Port{
 onmessage:((e:MessageEvent)=>void)|null=null;
 onerror:(()=>void)|null=null;
 onmessageerror:(()=>void)|null=null;
 messages:unknown[]=[]; terminated=false;
 postMessage(m:unknown){this.messages.push(m);}
 terminate(){this.terminated=true;}
 emit(m:unknown){this.onmessage?.({data:m} as MessageEvent);}
 asWorker(){return this as unknown as Worker;}
}
class Clock{
 callbacks=new Map<number,()=>void>();serial=0;
 set=(fn:()=>void,ms:number)=>{assert.ok(ms<=350);const id=++this.serial;this.callbacks.set(id,fn);return id;};
 clear=(id:unknown)=>{this.callbacks.delete(id as number);};
 expire(){for(const fn of [...this.callbacks.values()])fn();}
}
const nine=()=>[createBall(0,-.8,0),createBall(1,.6,0),createBall(2,-.4,0),createBall(9,.7,.25)];
const nineFallback={angle:0,power:.266,place:null};

test("client accepts decision only and plays exact privately saved pair including call; clone and stale id",async()=>{
 const p=prep(safe(),"solids"),w=new Port(),clock=new Clock(),client=new SafetyWorkerClient(()=>w.asWorker(),999,clock);
 const original=structuredClone(p.original),alternative=structuredClone(p.alternative),source=structuredClone(p.balls);
 const pending=client.compareEight(p.balls,p.group,p.original,p.alternative);
 const q=w.messages[0] as EightGuardRequest;
 p.balls[0]!.x=.123;p.original.plan.angle=123;p.alternative.calledPocket=5;
 assert.deepEqual(q.balls,source);assert.deepEqual(q.original,original);assert.deepEqual(q.alternative,alternative);
 const reply=runEightGuardRequest(q);assert.ok(reply);w.emit({...reply,id:q.id+5});assert.equal(w.terminated,false);
 // Even a transport modifying the outgoing request after computation must not alter stored plans.
 q.alternative.plan.angle=321;q.alternative.calledPocket=5;
 w.emit(reply);const r=await pending;
 assert.equal(r.source,"guarded-eight");assert.deepEqual(r.shot,alternative);
 assert.equal(client.isLatest(r.requestId),true);assert.ok(w.terminated);assert.equal(clock.callbacks.size,0);
});
test("worker rejection, budget, malformed or runtime error and unavailable return original exact call and shot",async()=>{
 const p=prep(safe(),"solids");
 for(const kind of ["reject","budget","not-ready","malformed","runtime","message","post","unavailable","constructor"]){
  const w=new Port(),clock=new Clock();
  if(kind==="post")w.postMessage=()=>{throw Error("transport")};
  const client=new SafetyWorkerClient(()=>kind==="unavailable"?null:kind==="constructor"?(()=>{throw Error("factory")})():w.asWorker(),350,clock);
  const pending=client.compareEight(p.balls,p.group,p.original,p.alternative);
  if(["reject","budget","not-ready"].includes(kind)){
   const counts=kind==="budget"?{attempts:1,ticks:600}:kind==="not-ready"?{attempts:0,ticks:0}:{attempts:2,ticks:950};
   w.emit({type:"eight-result",id:1,result:{status:kind,...counts}});
  }
  if(kind==="malformed")w.emit({type:"eight-result",id:1,result:{status:"accept",attempts:1,ticks:1201}});
  if(kind==="runtime")w.onerror?.();if(kind==="message")w.onmessageerror?.();
  const r=await pending;assert.equal(r.source,"fallback");assert.deepEqual(r.shot,p.original);
  assert.equal(clock.callbacks.size,0);assert.equal(client.isLatest(r.requestId),true);
 }
 if(typeof Worker==="undefined"){
  const r=await createBrowserSafetyClient().compareEight(p.balls,p.group,p.original,p.alternative);assert.equal(r.source,"fallback");assert.deepEqual(r.shot,p.original);
 }
});
test("timeout or cancellation ignores late acceptance and keeps original",async()=>{
 const p=prep(safe(),"solids");
 for(const cancel of [false,true]){
  const w=new Port(),clock=new Clock(),client=new SafetyWorkerClient(()=>w.asWorker(),100,clock);
  const pending=client.compareEight(p.balls,p.group,p.original,p.alternative),late=w.onmessage;
  const reply=runEightGuardRequest(w.messages[0]);assert.ok(reply);
  if(cancel)client.cancel();else clock.expire();
  const r=await pending;assert.equal(r.source,"fallback");assert.equal(r.reason,cancel?"cancelled":"timeout");assert.deepEqual(r.shot,p.original);
  assert.equal(client.isLatest(r.requestId),!cancel);assert.ok(w.terminated);
  late?.({data:reply} as MessageEvent);assert.equal(clock.callbacks.size,0);
 }
});
test("one generation and cancellation across nine and eight jobs in both directions",async()=>{
 const p=prep(safe(),"solids"),w1=new Port(),w2=new Port(),w3=new Port(),clock=new Clock(),ports=[w1,w2,w3];
 const client=new SafetyWorkerClient(()=>ports.shift()?.asWorker()??null,350,clock);
 const first=client.search(nine(),"club",nineFallback),nineLate=w1.onmessage,nineReply=runSafetyRequest(w1.messages[0]);
 const second=client.compareEight(p.balls,p.group,p.original,p.alternative),eightLate=w2.onmessage,eightReply=runEightGuardRequest(w2.messages[0]);
 const a=await first;assert.equal(a.source,"fallback");assert.equal(a.reason,"cancelled");assert.deepEqual(a.plan,nineFallback);
 assert.ok(w1.terminated);assert.equal(client.isLatest(a.requestId),false);
 nineLate?.({data:nineReply} as MessageEvent);w2.emit(nineReply);assert.ok(!w2.terminated);
 const third=client.search(nine(),"club",nineFallback),b=await second;
 assert.equal(b.source,"fallback");assert.equal(b.reason,"cancelled");assert.deepEqual(b.shot,p.original);
 assert.ok(w2.terminated);assert.equal(client.isLatest(b.requestId),false);
 eightLate?.({data:eightReply} as MessageEvent);w3.emit(eightReply);assert.ok(!w3.terminated);
 client.cancel();const c=await third;
 assert.equal(c.source,"fallback");assert.equal(c.reason,"cancelled");assert.ok(w3.terminated);assert.equal(clock.callbacks.size,0);
});

test("actual common worker entry routes both job types and ignores unrelated messages",async()=>{
 const p=prep(safe(),"solids"),sent:unknown[]=[];
 let listener:((event:MessageEvent<unknown>)=>void)|undefined;
 const previous=Object.getOwnPropertyDescriptor(globalThis,"self");
 Object.defineProperty(globalThis,"self",{configurable:true,value:{
  addEventListener(type:string,fn:(event:MessageEvent<unknown>)=>void){assert.equal(type,"message");listener=fn;},
  postMessage(message:unknown){sent.push(message);}
 }});
 try {
  await import("./ai-safety.worker.ts");assert.ok(listener);
  const a=request(p,7),b={type:"search",id:8,balls:nine(),level:"club"};
  listener({data:a} as MessageEvent);listener({data:b} as MessageEvent);
  listener({data:{type:"unknown",id:9}} as MessageEvent);
  assert.deepEqual(sent,[runEightGuardRequest(a),runSafetyRequest(b)]);
 } finally {
  if(previous)Object.defineProperty(globalThis,"self",previous);
  else Reflect.deleteProperty(globalThis,"self");
 }
});
