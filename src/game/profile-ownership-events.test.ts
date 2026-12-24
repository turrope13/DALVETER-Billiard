import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import { encodeProfile, decodeProfile, type ProfileV1 } from "./profile-codec.ts";

const KEY="dalveter-billiard-v1";
const initial:ProfileV1={coins:777,cue:"ash",felt:"club",ownedCues:["ash"],ownedFelts:["club"],volume:0.5,
  shake:true,haptic:true,camera:"over",wins:3,losses:1,streak:1,bestStreak:2,lastDaily:"",lastChalk:0,difficulty:"club",callPocket:false,dailyBest:2};
let id=0;
type Mod=typeof import("./store.ts");
type Change={key:string|null;oldValue:string|null;newValue:string|null;storageArea:object;isTrusted:boolean};
type Listener=(change:Change)=>void;
type Tab={storage:{getItem:(k:string)=>string|null;setItem:(k:string,v:string)=>void;removeItem:(k:string)=>void;clear:()=>void};
 listeners:Listener[];store:Mod;label:string;emit:(e:Change)=>void};

/** Host model only: actual store modules, separate window-local Storage facades, shared bytes.
 * The deterministic hook pauses A between its real getItem/compare and mutation while B completes
 * the competing synchronous operation. Recipient events are queued until explicit delivery.
 * This is ONE allowed cross-agent interleaving, not a claim about a browser's scheduling frequency.
 */
function fixture(t:TestContext,hasInitial=true){
 const savedWindow=Object.getOwnPropertyDescriptor(globalThis,"window");
 const savedStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 t.after(()=>{
   if(savedWindow)Object.defineProperty(globalThis,"window",savedWindow);else Reflect.deleteProperty(globalThis,"window");
   if(savedStorage)Object.defineProperty(globalThis,"localStorage",savedStorage);else Reflect.deleteProperty(globalThis,"localStorage");
 });
 const shared=new Map<string,string>(hasInitial?[[KEY,JSON.stringify(initial)]]:[]);
 const tabs:Tab[]=[];
 const queue:{tab:Tab;event:Change}[]=[];
 const writes:{label:string;key:string|null;oldValue:string|null;newValue:string|null}[]=[];
 let hook:null|(()=>void)=null;
 let afterRead:null|{tab:Tab;fn:()=>void}=null;
 const dispatch=(author:Tab,key:string|null,oldValue:string|null,newValue:string|null)=>{
   for(const tab of tabs)if(tab!==author)queue.push({tab,event:{key,oldValue,newValue,storageArea:tab.storage,isTrusted:true}});
 };
 async function tab(label:string):Promise<Tab>{
   const listeners:Listener[]=[];
   const storage={
     getItem(k:string){
       const observed=shared.get(k)??null;
       if(afterRead&&afterRead.tab===owner&&k===KEY){const {fn}=afterRead;afterRead=null;fn();}
       return observed;
     },
     setItem(k:string,v:string){
       // A store's actual read/compare already succeeded when entering setItem.
       if(hook){const run=hook;hook=null;run();}
       const before=shared.get(k)??null;
       if(before===v)return;
       shared.set(k,v);
       writes.push({label,key:k,oldValue:before,newValue:v});dispatch(owner,k,before,v);
     },
     removeItem(k:string){
       if(!shared.has(k))return;const before=shared.get(k)!;
       shared.delete(k);writes.push({label,key:k,oldValue:before,newValue:null});dispatch(owner,k,before,null);
     },
     clear(){
       if(!shared.size)return;
       shared.clear();writes.push({label,key:null,oldValue:null,newValue:null});dispatch(owner,null,null,null);
     },
   };
   const owner={storage,listeners,label,emit:(e:Change)=>listeners.forEach(f=>f(e))} as Tab;
   tabs.push(owner);
   Object.defineProperty(globalThis,"window",{value:{addEventListener:(type:string,listener:Listener)=>{if(type==="storage")listeners.push(listener);}},configurable:true});
   Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});
   owner.store=await import("./store.ts?ownership-event="+(++id));
   return owner;
 }
 return {tab,raw:()=>shared.get(KEY)??null,profile:()=>JSON.parse(shared.get(KEY)!),writes,
   pending:()=>queue.length,
   deliver(){while(queue.length){const next=queue.shift()!;next.tab.emit(next.event);}},
   afterNextRead(tab:Tab,fn:()=>void){assert.equal(afterRead,null);afterRead={tab,fn};},
   duringNextSet(fn:()=>void){assert.equal(hook,null);hook=fn;},
 };
}
const state=(t:Tab)=>t.store.useGame.getState();
const exported=(t:Tab)=>decodeProfile(t.store.exportProfileBytes(),{nowMs:Date.now()}).profile;
const bytes=(coins:number)=>encodeProfile({...initial,coins},Date.now());

test("CAS limitation witness: paused actual normal persist lets second author write before first writes; updates really race",async t=>{
 const f=fixture(t),a=await f.tab("A"),b=await f.tab("B");
 f.duringNextSet(()=>state(b).setShake(false));
 state(a).setVolume(0.25);
 assert.deepEqual(f.writes.map(w=>w.label),["B","A"]);
 assert.deepEqual(JSON.parse(f.writes[0].newValue!),{...initial,shake:false});
 assert.deepEqual(f.profile(),{...initial,volume:0.25});
 assert.deepEqual(exported(b),{...initial,shake:false});
 assert.equal(state(a).storageStatus,"ready");assert.equal(state(b).storageStatus,"ready");
 assert.equal(f.pending(),2);
 // Both writes finished, no event delivered yet. No production guarantee of atomic ownership.
});

test("race events latch both owners without rewriting disk; each in-memory branch remains exportable",async t=>{
 const f=fixture(t),a=await f.tab("A"),b=await f.tab("B");
 f.duringNextSet(()=>state(b).setShake(false));state(a).setVolume(0.25);
 const final=f.raw();
 f.deliver();
 assert.equal(state(a).storageStatus,"conflict");assert.equal(state(b).storageStatus,"conflict");
 assert.deepEqual(exported(a),{...initial,volume:0.25});assert.deepEqual(exported(b),{...initial,shake:false});
 assert.equal(f.raw(),final);assert.equal(f.writes.length,2);
 // Even A, the sequential last winner whose bytes still match disk, must not write after observing B's earlier event.
 state(a).grantCoins(9);state(b).grantCoins(10);
 assert.equal(f.raw(),final);assert.equal(f.writes.length,2);
 assert.equal(exported(a).coins,786);assert.equal(exported(b).coins,787);
});

test("racing explicit confirmed imports still have a last-writer limitation, but later events preserve both memory branches and stop writes",async t=>{
 const f=fixture(t),a=await f.tab("A"),b=await f.tab("B");
 const p=a.store.prepareProfileImport(bytes(100)),q=b.store.prepareProfileImport(bytes(200));
 assert.ok(p.ok&&q.ok);
 let bResult:unknown;
 f.duringNextSet(()=>{bResult=b.store.commitProfileImport(q.preview.token);});
 assert.deepEqual(a.store.commitProfileImport(p.preview.token),{ok:true});
 assert.deepEqual(bResult,{ok:true});assert.equal(f.profile().coins,100);assert.equal(f.writes.length,2);
 f.deliver();
 assert.equal(state(a).storageStatus,"conflict");assert.equal(state(b).storageStatus,"conflict");
 assert.equal(exported(a).coins,100);assert.equal(exported(b).coins,200);
 assert.deepEqual(a.store.prepareProfileImport(bytes(300)),{ok:false,reason:"stale"});
 assert.deepEqual(b.store.prepareProfileImport(bytes(400)),{ok:false,reason:"stale"});assert.equal(f.writes.length,2);
});

test("observed ABA invalidates pending import even though the legacy bytes return exactly to the prior snapshot",async t=>{
 const f=fixture(t),a=await f.tab("A"),other=await f.tab("external");
 const old=f.raw()!;
 const p=a.store.prepareProfileImport(bytes(123));assert.ok(p.ok);
 other.storage.setItem(KEY,JSON.stringify({...initial,coins:99}));other.storage.setItem(KEY,old);
 assert.equal(f.raw(),old);assert.equal(state(a).storageStatus,"ready");
 f.deliver();
 assert.equal(state(a).storageStatus,"conflict");
 assert.deepEqual(a.store.commitProfileImport(p.preview.token),{ok:false,reason:"stale"});
 assert.equal(f.raw(),old);assert.deepEqual(exported(a),initial);assert.equal(f.writes.length,2);
});

test("external deletion then identical recreation, including clear event, cannot silently resume writing",async t=>{
 const f=fixture(t),a=await f.tab("A"),b=await f.tab("B");
 const old=f.raw()!;b.storage.clear();b.storage.setItem(KEY,old);
 assert.equal(f.raw(),old);f.deliver();
 assert.equal(state(a).storageStatus,"conflict");state(a).setVolume(0.8);
 assert.equal(f.raw(),old);assert.equal(f.writes.length,2);assert.equal(exported(a).volume,0.8);
});

test("unrelated key, different storage object, fabricated event and identical value do not revoke ownership",async t=>{
 const f=fixture(t),a=await f.tab("A"),b=await f.tab("B");
 b.storage.setItem("other-key","synthetic");f.deliver();
 a.emit({key:KEY,oldValue:f.raw(),newValue:"foreign",storageArea:{},isTrusted:true});
 a.emit({key:KEY,oldValue:f.raw(),newValue:"synthetic",storageArea:a.storage,isTrusted:false});
 a.emit({key:KEY,oldValue:f.raw(),newValue:f.raw(),storageArea:a.storage,isTrusted:true});
 assert.equal(state(a).storageStatus,"ready");
 state(a).setVolume(0.4);assert.equal(f.profile().volume,0.4);assert.equal(f.writes.length,2);
});

test("same-origin clear without any known stored profile does not falsely retire a new profile before its first save",async t=>{
 const f=fixture(t,false),a=await f.tab("A"),b=await f.tab("B");
 b.storage.setItem("other-key","synthetic");b.storage.clear();f.deliver();
 assert.equal(state(a).storageStatus,"ready");assert.equal(f.raw(),null);
 state(a).setVolume(0.4);assert.equal(f.profile().volume,0.4);assert.equal(f.writes.length,3);
});

test("if an external mutation is not delivered, existing per-write snapshot guard still catches observed raw mismatch",async t=>{
 const f=fixture(t),a=await f.tab("A"),b=await f.tab("B");
 state(b).setVolume(0.4);const saved=f.raw();
 state(a).setShake(false);
 assert.equal(state(a).storageStatus,"conflict");assert.equal(f.raw(),saved);assert.equal(f.writes.length,1);
});

test("unchanged autosave cannot overwrite a competing update after its snapshot read",async t=>{
 const f=fixture(t),a=await f.tab("A"),b=await f.tab("B");
 f.afterNextRead(a,()=>state(b).setShake(false));
 state(a).setVolume(initial.volume);
 assert.deepEqual(f.writes.map(w=>w.label),["B"]);
 assert.equal(f.profile().shake,false);
 f.deliver();
 assert.equal(state(a).storageStatus,"conflict");
 assert.equal(state(b).storageStatus,"ready");
 assert.deepEqual(exported(a),initial);
});

test("reselecting an owned cue retains a synchronous subscriber's newly persisted reward",async t=>{
 const f=fixture(t),a=await f.tab("A");
 const off=a.store.useGame.subscribe(()=>{off();state(a).grantCoins(9);});
 assert.equal(state(a).buyCue("ash"),true);
 assert.equal(state(a).coins,initial.coins+9);
 assert.equal(f.profile().coins,state(a).coins);
 assert.deepEqual(exported(a),f.profile());
});
