import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createBall } from "./physics.ts";
import { findNineSafety } from "./ai-safety.ts";
import { SafetyWorkerClient, createBrowserSafetyClient } from "./ai-safety-client.ts";
import { runSafetyRequest, type SafetyReply, type SafetyRequest } from "./ai-safety-protocol.ts";
import { prepareRivalShot } from "./rival-prepare.ts";
import { chooseShot } from "./ai.ts";
import { shapeShot } from "./difficulty.ts";

const known = () => [createBall(0,-.8,0),createBall(1,.6,0),createBall(2,-.4,0),createBall(9,.7,.25)];
const fallback = { angle: 0, power: .266, place: null };
class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  messages: SafetyRequest[] = [];
  terminated = false;
  postMessage(message: SafetyRequest) { this.messages.push(message); }
  terminate() { this.terminated = true; }
  emit(reply: unknown) { this.onmessage?.({ data: reply } as MessageEvent); }
  asWorker() { return this as unknown as Worker; }
}
class FakeClock {
  callbacks = new Map<number, () => void>();
  sequence = 0;
  set = (fn: () => void, ms: number) => { assert.ok(ms <= 350); const id=++this.sequence;this.callbacks.set(id,fn);return id; };
  clear = (id: unknown) => { this.callbacks.delete(id as number); };
  expire() { for (const fn of [...this.callbacks.values()]) fn(); }
}
test("prepare direct plans synchronously; fallback shaped exactly once before worker", () => {
  const rand = Math.random; Math.random = () => .5;
  try {
    const direct = [createBall(0,-.5,0),createBall(1,0,.2),createBall(9,.8,.2)];
    const checks = [
      { balls:direct,hand:false,nine:true,only:1,expected:"ready" },
      { balls:known(),hand:true,nine:true,only:1,expected:"ready" },
      { balls:known(),hand:false,nine:false,only:undefined,expected:"ready" },
      { balls:known(),hand:false,nine:true,only:1,expected:"search" }
    ] as const;
    for(const c of checks){
      const plan = chooseShot(c.balls,null,true,c.hand,false,c.only);assert.ok(plan);
      const shaped = shapeShot(plan,"soft",()=>.5);
      const prep = prepareRivalShot(c.balls,null,true,c.hand,false,"soft",c.nine,c.only);
      assert.equal(prep.kind,c.expected);
      assert.deepEqual(prep.kind==="ready"?prep.plan:prep.fallback,shaped);
      if(prep.kind==="search"){assert.notEqual(prep.balls,c.balls);assert.notEqual(prep.balls[0],c.balls[0]);}
    }
    const moving = known(); moving[0]!.vx=.5;
    assert.equal(prepareRivalShot(moving,null,true,false,false,"club",true,1).kind,"ready");
  } finally { Math.random=rand; }
});
test("worker requests clone table, ignore foreign id, and preserve validated final plan",async()=>{
 const balls=known(),worker=new FakeWorker(),clock=new FakeClock(),client=new SafetyWorkerClient(()=>worker.asWorker(),350,clock);
 const expected=findNineSafety(balls,"soft");assert.equal(expected.status,"found");
 const pending=client.search(balls,"soft",fallback),request=worker.messages[0]!;
 balls[0]!.x=.123;assert.equal(request.balls[0]!.x,-.8);
 const reply=runSafetyRequest(request);assert.ok(reply);assert.equal(reply.type,"result");
 worker.emit({...reply,id:request.id+999});
 assert.equal(worker.terminated,false);assert.equal(clock.callbacks.size,1);
 worker.emit(reply);const result=await pending;
 assert.equal(result.source,"safety");assert.deepEqual(result.plan,expected.plan);assert.equal(client.isLatest(result.requestId),true);assert.equal(worker.terminated,true);assert.equal(clock.callbacks.size,0);
});
test("unavailable worker, constructor throw, and Node browser factory fallback",async()=>{
 for(const factory of [()=>null,()=>{throw Error("blocked")}]) {
   const client=new SafetyWorkerClient(factory),result=await client.search(known(),"club",fallback);
   assert.equal(result.source,"fallback");assert.deepEqual(result.plan,fallback);assert.equal(result.source==="fallback"&&result.reason,"unavailable");
 }
 if(typeof Worker==="undefined"){
   const result=await createBrowserSafetyClient().search(known(),"club",fallback);
   assert.equal(result.source==="fallback"&&result.reason,"unavailable");
 }
});
test("worker runtime errors, clone errors and malformed replies preserve fallback",async()=>{
 for(const kind of ["runtime","message","malformed","post"]){
  const w=new FakeWorker(),clock=new FakeClock();
  if(kind==="post")w.postMessage=()=>{throw Error("transport")};
  const client=new SafetyWorkerClient(()=>w.asWorker(),350,clock),pending=client.search(known(),"club",fallback);
  if(kind==="runtime")w.onerror?.();
  if(kind==="message")w.onmessageerror?.();
  if(kind==="malformed")w.emit({type:"result",id:w.messages[0]!.id,result:{status:"found",attempts:99,ticks:9,plan:fallback}});
  const r=await pending;assert.equal(r.source==="fallback"&&r.reason,"error");assert.deepEqual(r.plan,fallback);assert.ok(w.terminated);assert.equal(clock.callbacks.size,0);
 }
});
test("timeout returns fallback; late reply does not resurrect request",async()=>{
 const w=new FakeWorker(),clock=new FakeClock(),client=new SafetyWorkerClient(()=>w.asWorker(),100,clock);
 const pending=client.search(known(),"club",fallback),late=w.onmessage,reply=runSafetyRequest(w.messages[0]!);
 clock.expire();const r=await pending;assert.equal(r.source==="fallback"&&r.reason,"timeout");assert.ok(w.terminated);
 late?.({data:reply} as MessageEvent);assert.equal(clock.callbacks.size,0);assert.equal(client.isLatest(r.requestId),true);
});
test("cancel and replacement invalidate old generations, stale replies ignored",async()=>{
 const first=new FakeWorker(),second=new FakeWorker(),clock=new FakeClock();let workers=[first,second];
 const client=new SafetyWorkerClient(()=>workers.shift()?.asWorker()??null,350,clock);
 const old=client.search(known(),"club",fallback),stale=first.onmessage,reply=runSafetyRequest(first.messages[0]!);
 const current=client.search(known(),"soft",fallback);const a=await old;
 assert.equal(a.source==="fallback"&&a.reason,"cancelled");assert.equal(client.isLatest(a.requestId),false);assert.ok(first.terminated);
 stale?.({data:reply} as MessageEvent);second.emit(reply); // stale id even on current channel
 assert.equal(second.terminated,false);client.cancel();const b=await current;
 assert.equal(b.source==="fallback"&&b.reason,"cancelled");assert.equal(client.isLatest(b.requestId),false);assert.ok(second.terminated);assert.equal(clock.callbacks.size,0);
});
test("worker protocol validates type, id, inputs and no-candidate result",async()=>{
 assert.equal(runSafetyRequest({type:"search",id:-1}),null);
 assert.deepEqual(runSafetyRequest({type:"search",id:2,balls:[],level:"invalid"}),{type:"error",id:2});
 const worker=new FakeWorker(),clock=new FakeClock(),client=new SafetyWorkerClient(()=>worker.asWorker(),350,clock),p=client.search(known(),"club",fallback);
 const reply:SafetyReply={type:"result",id:worker.messages[0]!.id,result:{status:"exhausted",plan:null,attempts:46,ticks:4000}};
 worker.emit(reply);const r=await p;assert.equal(r.source==="fallback"&&r.reason,"exhausted");assert.deepEqual(r.plan,fallback);
});
