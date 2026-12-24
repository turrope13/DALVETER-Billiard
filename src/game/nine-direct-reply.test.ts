import assert from "node:assert/strict";
import test from "node:test";
import {createBall} from "./physics.ts";
import {SafetyWorkerClient} from "./ai-safety-client.ts";
import {runSafetyRequest,type SafetyRequest} from "./ai-safety-protocol.ts";
import {type PlannedShot} from "./ai.ts";
const original=()=>({angle:-3.071248868485098,power:0.4952048181267181,place:null});
const board=()=>[[0,0.8117231685854495,-0.1980463543906808],[5,0.06595186114311219,-0.25968563236296177],[6,0.6350886071473361,-0.26730069626122716],[7,-0.5399296573922039,0.0546840188279748],[8,-0.7866535711102188,0.08600788295269013],[9,-0.9628170291893184,-0.061868693791329865]].map(([i,x,z])=>createBall(i!,x!,z!));
class FakeWorker {
 onmessage:null|Worker["onmessage"]=null;onerror:null|Worker["onerror"]=null;onmessageerror:null|Worker["onmessageerror"]=null;
 messages:SafetyRequest[]=[];terminated=0;
 postMessage(m:SafetyRequest){this.messages.push(m)}terminate(){this.terminated++}emit(data:unknown){this.onmessage?.call(this as unknown as Worker,{data} as MessageEvent)}
}
class FakeClock {sequence=0;callbacks=new Map<number,()=>void>();set=(fn:()=>void,ms:number)=>{assert.ok(ms<=350);const id=++this.sequence;this.callbacks.set(id,fn);return id};clear=(id:unknown)=>{this.callbacks.delete(id as number)};expire(){for(const f of [...this.callbacks.values()])f()}}
function open(verify=true){const worker=new FakeWorker(),clock=new FakeClock(),client=new SafetyWorkerClient(()=>worker as unknown as Worker,350,clock);const input=board(),fallback=original(),saved={...fallback};const pending=client.search(input,"sharp",fallback,verify);return {worker,clock,client,input,fallback,saved,pending,request:worker.messages[0]!}}
function actual(req:SafetyRequest){const reply=runSafetyRequest(req);assert.ok(reply&&'result' in reply);const result=reply.result;assert.equal(result.status,'found');assert.ok(result.plan);return {reply,result:{...result,plan:{...result.plan}}};}
const badCases=[
 {name:'original adversarial legacy-type impossible stats and zero power',body:(r:any)=>({type:'result',result:{...r,attempts:48,ticks:2,plan:{angle:0,power:0,place:null}}})},
 {name:'legacy success discriminator with otherwise valid candidate',body:(r:any)=>({type:'result',result:r})},
 {name:'verified impossible stats and zero power',body:(r:any)=>({type:'verified-direct-result',result:{...r,attempts:48,ticks:2,plan:{angle:0,power:0,place:null}}})},
 {name:'verified ticks fewer than attempts',body:(r:any)=>({type:'verified-direct-result',result:{...r,ticks:r.attempts-1}})},
 {name:'verified ticks exceed per-trial aggregate',body:(r:any)=>({type:'verified-direct-result',result:{...r,ticks:r.attempts*1440+1}})},
 {name:'verified impossible trial ordinal 48',body:(r:any)=>({type:'verified-direct-result',result:{...r,attempts:48,ticks:100}})},
 {name:'verified zero power with valid counters',body:(r:any)=>({type:'verified-direct-result',result:{...r,plan:{...r.plan,power:0}}})},
 {name:'verified angle outside generator range',body:(r:any)=>({type:'verified-direct-result',result:{...r,plan:{...r.plan,angle:20}}})},
 {name:'verified angle inside broad range but not exact ordinal',body:(r:any)=>({type:'verified-direct-result',result:{...r,plan:{...r.plan,angle:r.plan.angle+1e-6}}})},
 {name:'verified alternative valid power on wrong ordinal',body:(r:any)=>({type:'verified-direct-result',result:{...r,plan:{...r.plan,power:r.plan.power===.55*1.06?.75*1.06:.55*1.06}}})},
 {name:'verified wrong trial ordinal with unchanged plan',body:(r:any)=>({type:'verified-direct-result',result:{...r,attempts:r.attempts+1}})},
] as const;
for(const c of badCases)test('guard rejects '+c.name,async()=>{const x=open();try{const {result}=actual(x.request);x.worker.emit({id:x.request.id,...c.body(result)});const r=await x.pending;assert.equal(r.source,'fallback');assert.deepEqual(r.plan,x.saved);assert.equal(r.source==='fallback'&&r.reason,'error');assert.equal(x.worker.terminated,1);assert.equal(x.clock.callbacks.size,0)}finally{x.clock.expire()}});
test('valid scoped reply at exact ordinal survives caller mutation; stale generation reply ignored',async()=>{const x=open();try{const {reply,result}=actual(x.request);assert.equal(reply.type,'verified-direct-result');x.input[0]!.x=0;x.fallback.angle=0;const copy={type:'verified-direct-result',id:x.request.id,result};x.worker.emit({...copy,id:x.request.id+1});assert.equal(x.worker.terminated,0);x.worker.emit(copy);const r=await x.pending;assert.equal(r.source,'safety');assert.deepEqual(r.plan,result.plan);assert.equal(x.worker.terminated,1)}finally{x.clock.expire()}});
test('specific verified response after watchdog does not alter original or resurrect request',async()=>{const x=open();const {result}=actual(x.request),late=x.worker.onmessage;const payload={type:'verified-direct-result',id:x.request.id,result};x.clock.expire();const r=await x.pending;assert.equal(r.source,'fallback');assert.equal(r.source==='fallback'&&r.reason,'timeout');assert.deepEqual(r.plan,x.saved);late?.call(x.worker as unknown as Worker,{data:payload} as MessageEvent);assert.equal(x.clock.callbacks.size,0);assert.equal(x.worker.terminated,1)});
test('old search refuses guarded result, still accepts exact legacy result',async()=>{const x=open(false),y=open(false);try{const r=actual(x.request);x.worker.emit({type:'verified-direct-result',id:x.request.id,result:r.result});const fail=await x.pending;assert.equal(fail.source,'fallback');assert.deepEqual(fail.plan,x.saved);const ordinary=actual(y.request);assert.equal(ordinary.reply.type,'result');y.worker.emit(ordinary.reply);const ok=await y.pending;assert.equal(ok.source,'safety');assert.deepEqual(ok.plan,ordinary.result.plan)}finally{x.clock.expire();y.clock.expire()}});
test('guard validator binds candidate to its private board, not an altered outbound packet',async()=>{const x=open();try{
 // A fake mutable port is intentionally stronger than actual structured clone.
 // Altering the received packet cannot mutate the client's saved geometry.
 const cue=x.request.balls.find(b=>b.id===0)!;const target=x.request.balls.find(b=>b.id===5)!;cue.x-=.4;cue.z+=.12;
 const fake={type:'verified-direct-result',id:x.request.id,result:{status:'found',attempts:2,ticks:350,plan:{angle:Math.atan2(target.z-cue.z,target.x-cue.x),power:.55*1.06,place:null}}};
 x.worker.emit(fake);const r=await x.pending;assert.equal(r.source,'fallback');assert.deepEqual(r.plan,x.saved);assert.equal(r.source==='fallback'&&r.reason,'error')
 }finally{x.clock.expire()}});
