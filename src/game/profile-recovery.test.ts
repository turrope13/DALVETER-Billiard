import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import { encodeProfile, decodeProfile, MAX_PROFILE_BYTES, type ProfileV1 } from "./profile-codec.ts";

const KEY="dalveter-billiard-v1";
const initial:ProfileV1={coins:777,cue:"ash",felt:"club",ownedCues:["ash"],ownedFelts:["club"],volume:0.5,
  shake:true,haptic:true,camera:"over",wins:3,losses:1,streak:1,bestStreak:2,lastDaily:"",lastChalk:0,difficulty:"club",callPocket:false,dailyBest:2};
let seq=0;
type Mod=typeof import("./store.ts");
function fixture(t:TestContext,deniedInitially=false){
 const savedWindow=Object.getOwnPropertyDescriptor(globalThis,"window"),savedStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 t.after(()=>{
   if(savedWindow)Object.defineProperty(globalThis,"window",savedWindow);else Reflect.deleteProperty(globalThis,"window");
   if(savedStorage)Object.defineProperty(globalThis,"localStorage",savedStorage);else Reflect.deleteProperty(globalThis,"localStorage");
 });
 let raw:string|null=JSON.stringify(initial),denied=deniedInitially,reads=0,writes=0;
 const storage={getItem(k:string){assert.equal(k,KEY);reads++;if(denied)throw new DOMException("synthetic","SecurityError");return raw;},
  setItem(k:string,v:string){assert.equal(k,KEY);writes++;raw=v;}};
 Object.defineProperty(globalThis,"window",{value:{},configurable:true});
 Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});
 return {load:async():Promise<Mod>=>import("./store.ts?recovery="+(++seq)),raw:()=>raw,reads:()=>reads,writes:()=>writes,
  external(v:string|null){raw=v;},deny(v:boolean){denied=v;}};
}
const current=(m:Mod)=>decodeProfile(m.exportProfileBytes(),{nowMs:Date.now()}).profile;
const stored=(m:Mod)=>{
 // Baseline absence of separate saved-branch export is a concrete recovery capability deficit.
 assert.equal(typeof m.exportSavedProfileBytes,"function","no read-only stored-branch export API");
 return m.exportSavedProfileBytes();
};
const decode=(bytes:Uint8Array)=>decodeProfile(bytes,{nowMs:Date.now()}).profile;

test("one retained conflicted session can export its memory and the other saved branch without reload or write",async t=>{
 const f=fixture(t),a=await f.load(),b=await f.load();
 const other={...initial,coins:40,shake:false};
 const p=b.prepareProfileImport(encodeProfile(other,Date.now()));assert.ok(p.ok);assert.deepEqual(b.commitProfileImport(p.preview.token),{ok:true});
 a.useGame.getState().setVolume(0.25);
 assert.equal(a.useGame.getState().storageStatus,"conflict");
 assert.deepEqual(current(a),{...initial,volume:0.25});
 const before=a.useGame.getState(),raw=f.raw(),writes=f.writes(),reads=f.reads();
 const result=stored(a);assert.ok(result.ok);assert.deepEqual(decode(result.bytes),other);
 assert.equal(f.reads(),reads+1);assert.equal(f.writes(),writes);assert.equal(f.raw(),raw);assert.equal(a.useGame.getState(),before);
 assert.deepEqual(current(a),{...initial,volume:0.25});
 // Reading another profile never confers ownership or enables an ordinary save.
 a.useGame.getState().grantCoins(9);assert.equal(f.writes(),writes);assert.equal(f.raw(),raw);
});
test("saved-copy read is a point-in-time immutable export, never a migration or ownership acknowledgement",async t=>{
 const f=fixture(t),a=await f.load(),old=a.useGame.getState();
 const first={...initial,coins:5},second={...initial,coins:6};
 f.external(JSON.stringify(first));const one=stored(a);assert.ok(one.ok);
 f.external(JSON.stringify(second));const two=stored(a);assert.ok(two.ok);
 assert.deepEqual(decode(one.bytes),first);assert.deepEqual(decode(two.bytes),second);assert.equal(a.useGame.getState(),old);
 assert.equal(f.writes(),0);
 a.useGame.getState().setShake(false);
 assert.equal(a.useGame.getState().storageStatus,"conflict");assert.equal(f.writes(),0);assert.deepEqual(JSON.parse(f.raw()!),second);
});
test("missing and denied stored record are explicit non-success; current memory export survives",async t=>{
 const f=fixture(t),a=await f.load(),old=a.useGame.getState();
 f.external(null);
 assert.deepEqual(stored(a),{ok:false,reason:"missing"});
 f.deny(true);assert.deepEqual(stored(a),{ok:false,reason:"storage-unavailable"});
 assert.deepEqual(current(a),initial);assert.equal(a.useGame.getState(),old);assert.equal(f.writes(),0);
});
test("startup denial has no saved authority and never retries access in the retained session",async t=>{
 const f=fixture(t,true),a=await f.load(),old=a.useGame.getState(),reads=f.reads();
 f.deny(false);assert.deepEqual(stored(a),{ok:false,reason:"storage-unavailable"});
 assert.equal(f.reads(),reads);assert.equal(f.writes(),0);assert.equal(a.useGame.getState(),old);
});
test("ambiguous C13 legacy keys, malformed data, partial schema and future timestamp refuse export, preserving raw",async t=>{
 const f=fixture(t),a=await f.load();
 const canonical=JSON.stringify(initial);
 const invalid:[string,string][]=[
  [canonical.replace('"coins":777','"coins":777,"\\u0063oins":999'),"json"],
  ["{","json"],["","size"],["{}","schema"],
  [JSON.stringify({...initial,lastChalk:Date.now()+86400000}),"value"],
  ['"\ud800"',"encoding"],
 ];
 for(const [raw,code] of invalid){
   f.external(raw);const r=stored(a);assert.deepEqual(r,{ok:false,reason:"invalid-profile",code});
   assert.equal(f.raw(),raw);assert.equal(f.writes(),0);assert.deepEqual(current(a),initial);
 }
});
test("serialized byte cap checks both UTF16 preallocation and UTF8 raw size; exact-cap valid saved profile still readable",async t=>{
 const f=fixture(t),a=await f.load(),canonical=JSON.stringify(initial);
 f.external(" ".repeat(MAX_PROFILE_BYTES+1));assert.deepEqual(stored(a),{ok:false,reason:"invalid-profile",code:"size"});
 f.external("é".repeat(MAX_PROFILE_BYTES/2+1));assert.deepEqual(stored(a),{ok:false,reason:"invalid-profile",code:"size"});
 const exact=canonical+" ".repeat(MAX_PROFILE_BYTES-canonical.length);
 f.external(exact);const r=stored(a);assert.ok(r.ok);assert.deepEqual(decode(r.bytes),initial);
 assert.equal(f.raw(),exact);assert.equal(f.writes(),0);
});
test("an external raw mismatch discovered by prepare or confirm immediately exposes conflict recovery even without storage events",async t=>{
 const f=fixture(t),a=await f.load(),b=await f.load();
 const source=encodeProfile({...initial,coins:42},Date.now());
 const p=a.prepareProfileImport(source);assert.ok(p.ok);
 const other=JSON.stringify({...initial,coins:999});f.external(other);
 assert.deepEqual(a.commitProfileImport(p.preview.token),{ok:false,reason:"stale"});
 assert.equal(a.useGame.getState().storageStatus,"conflict","observed confirm mismatch must expose conflict copy options");
 assert.deepEqual(b.prepareProfileImport(source),{ok:false,reason:"stale"});
 assert.equal(b.useGame.getState().storageStatus,"conflict","observed prepare mismatch must expose conflict copy options");
 for(const tab of [a,b]){const r=stored(tab);assert.ok(r.ok);assert.equal(decode(r.bytes).coins,999);assert.deepEqual(current(tab),initial);}
 assert.equal(f.writes(),0);assert.equal(f.raw(),other);
});
test("same-session memory change invalidates preview without falsely claiming cross-tab storage conflict",async t=>{
 const f=fixture(t),a=await f.load();
 const p=a.prepareProfileImport(encodeProfile({...initial,coins:42},Date.now()));assert.ok(p.ok);
 a.useGame.getState().setVolume(0.25);
 assert.deepEqual(a.commitProfileImport(p.preview.token),{ok:false,reason:"stale"});
 assert.equal(a.useGame.getState().storageStatus,"ready");
 assert.equal(f.writes(),1);assert.deepEqual(current(a),{...initial,volume:0.25});
});
test("an own canonicalizing write with identical memory may stale the preview but is not another-tab conflict",async t=>{
 const f=fixture(t);
 f.external(JSON.stringify(initial,null,2));const a=await f.load();
 const p=a.prepareProfileImport(encodeProfile({...initial,coins:42},Date.now()));assert.ok(p.ok);
 a.useGame.getState().setVolume(initial.volume); // memory same; known storage bytes normalized by own write
 assert.equal(f.writes(),1);
 assert.deepEqual(a.commitProfileImport(p.preview.token),{ok:false,reason:"stale"});
 assert.equal(a.useGame.getState().storageStatus,"ready");
 assert.deepEqual(current(a),initial);
});
