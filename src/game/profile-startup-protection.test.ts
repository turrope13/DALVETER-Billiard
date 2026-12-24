import test,{type TestContext} from "node:test";
import assert from "node:assert/strict";
import {encodeProfile,decodeProfile,MAX_PROFILE_BYTES,type ProfileV1} from "./profile-codec.ts";

const KEY="dalveter-billiard-v1";
const old:ProfileV1={coins:777,cue:"ash",felt:"club",ownedCues:["ash"],ownedFelts:["club"],volume:.5,shake:true,haptic:true,camera:"over",wins:3,losses:1,streak:1,bestStreak:2,lastDaily:"",lastChalk:0,difficulty:"club",callPocket:false,dailyBest:2};
let seq=0;type Store=typeof import("./store.ts");
function fixture(t:TestContext,initial:string|null,readDenied=false){
 const savedWindow=Object.getOwnPropertyDescriptor(globalThis,"window"),savedStorage=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 t.after(()=>{if(savedWindow)Object.defineProperty(globalThis,"window",savedWindow);else Reflect.deleteProperty(globalThis,"window");if(savedStorage)Object.defineProperty(globalThis,"localStorage",savedStorage);else Reflect.deleteProperty(globalThis,"localStorage");});
 let raw=initial,reads=0,writes=0,denied=readDenied;
 const storage={getItem(k:string){assert.equal(k,KEY);reads++;if(denied)throw new DOMException("synthetic","SecurityError");return raw;},setItem(k:string,v:string){assert.equal(k,KEY);writes++;raw=v;}};
 Object.defineProperty(globalThis,"window",{value:{addEventListener(){}},configurable:true});
 Object.defineProperty(globalThis,"localStorage",{value:storage,configurable:true});
 return {open:():Promise<Store>=>import("./store.ts?startup-protect="+(++seq)),raw:()=>raw,reads:()=>reads,writes:()=>writes,replace:(v:string|null)=>{raw=v;},deny:(v:boolean)=>{denied=v;}};
}
const file=()=>encodeProfile({...old,coins:42},Date.now());
const memory=(m:Store)=>decodeProfile(m.exportProfileBytes(),{nowMs:Date.now()}).profile;
const ambiguous=[
 JSON.stringify({format:"dalveter-billiard-profile",version:2,profile:{...old,future:55}}),
 JSON.stringify({...old,futureCounter:12345}),
 '{"coins":111,"\\u0063oins":777}',
 '{"coins":777,"ownedCues":[{"nested":1,"\\u006eested":2}]}',
 '{"coins":777,"__proto__":{"coins":55}}',
 '{"coins":777,"constructor":42}',
 "", "{", "null", "[]", "false",
 '{"coins":"'+String.fromCharCode(0xd800)+'"}',
 JSON.stringify({...old})+" ".repeat(MAX_PROFILE_BYTES),
];
test("startup future version and additive unknown fields are never overwritten by settings, reward or confirmed import", async t=>{
 for(const raw of ambiguous.slice(0,2)){
  const f=fixture(t,raw),m=await f.open(),g=m.useGame;
  assert.equal(g.getState().storageStatus,"protected");
  assert.equal(f.writes(),0);
  g.getState().setVolume(.2);g.getState().grantCoins(9);
  assert.equal(g.getState().storageStatus,"protected");assert.equal(f.raw(),raw);assert.equal(f.writes(),0);
  assert.deepEqual(m.prepareProfileImport(file()),{ok:false,reason:"protected-profile"});
  assert.deepEqual(m.commitProfileImport(1),{ok:false,reason:"no-preview"});assert.equal(f.raw(),raw);assert.equal(f.writes(),0);
  assert.equal(memory(m).volume,.2);assert.equal(memory(m).coins,269);
 }
});
test("duplicate escaped/nested keys, dangerous unknown keys, invalid roots, invalid Unicode and oversized source remain untouched",async t=>{
 for(const raw of ambiguous.slice(2)){
  const f=fixture(t,raw),m=await f.open();
  assert.equal(m.useGame.getState().storageStatus,"protected",raw.slice(0,80));
  m.useGame.getState().setShake(false);
  assert.equal(f.raw(),raw);assert.equal(f.writes(),0);
  assert.deepEqual(m.prepareProfileImport(file()),{ok:false,reason:"protected-profile"});
 }
});
test("protected raw recovery is a separately labelled lossless startup snapshot, not an accepted import and never rereads or writes storage",async t=>{
 const raw='{"coins":777,"future":"'+String.fromCharCode(0xd800)+'"}';
 const f=fixture(t,raw),m=await f.open();
 assert.equal(typeof m.exportProtectedRawSnapshot,"function");
 const readCount=f.reads();f.replace(JSON.stringify({...old,coins:999}));f.deny(true);
 const backup=m.exportProtectedRawSnapshot();assert.ok(backup.ok);
 assert.deepEqual(JSON.parse(new TextDecoder().decode(backup.bytes)),{format:"dalveter-billiard-raw-recovery",version:1,raw});
 backup.bytes.fill(0);const second=m.exportProtectedRawSnapshot();assert.ok(second.ok);
 assert.equal(JSON.parse(new TextDecoder().decode(second.bytes)).raw,raw);
 assert.throws(()=>decodeProfile(second.bytes,{nowMs:Date.now(),allowLegacyV1:true}));
 m.useGame.getState().setHaptic(false);assert.equal(m.useGame.getState().storageStatus,"protected");assert.equal(f.reads(),readCount);assert.equal(f.writes(),0);assert.equal(JSON.parse(f.raw()!).coins,999);
});
test("raw recovery bounds the downloadable snapshot but never truncates or changes oversized stored data",async t=>{
 const raw="x".repeat(65537);const f=fixture(t,raw),m=await f.open();
 assert.equal(m.useGame.getState().storageStatus,"protected");
 assert.deepEqual(m.exportProtectedRawSnapshot(),{ok:false,reason:"too-large"});assert.equal(f.raw(),raw);assert.equal(f.writes(),0);
});
test("unexpected valid envelope under legacy key can be exported but is not silently converted or replaced",async t=>{
 const raw=new TextDecoder().decode(encodeProfile(old,Date.now()));const f=fixture(t,raw),m=await f.open();
 assert.equal(m.useGame.getState().storageStatus,"protected");
 const saved=m.exportSavedProfileBytes();assert.ok(saved.ok);assert.deepEqual(decodeProfile(saved.bytes,{nowMs:Date.now()}).profile,old);
 m.useGame.getState().setVolume(.1);assert.equal(f.raw(),raw);assert.equal(f.writes(),0);
});
test("known legacy partial field salvage, genuine missing record and exact-size canonical whitespace retain supported write/import behavior",async t=>{
 for(const raw of [null,JSON.stringify({coins:777,wins:4,shake:false,volume:"bad"}),JSON.stringify(old)+" ".repeat(MAX_PROFILE_BYTES-JSON.stringify(old).length)]){
  const f=fixture(t,raw),m=await f.open();assert.equal(m.useGame.getState().storageStatus,"ready");assert.equal(f.writes(),0);
  if(raw?.startsWith('{"coins":777,"wins"')){assert.equal(m.useGame.getState().coins,777);assert.equal(m.useGame.getState().wins,4);assert.equal(m.useGame.getState().shake,false);}
  const p=m.prepareProfileImport(file());assert.ok(p.ok);assert.deepEqual(m.commitProfileImport(p.preview.token),{ok:true});assert.equal(f.writes(),1);
  assert.equal((await f.open()).useGame.getState().coins,42);
 }
});
test("startup permission denial is not a protected raw export and never retries unseen authority",async t=>{
 const raw=JSON.stringify(old),f=fixture(t,raw,true),m=await f.open();assert.equal(m.useGame.getState().storageStatus,"session-only");
 f.deny(false);assert.deepEqual(m.exportProtectedRawSnapshot(),{ok:false,reason:"not-protected"});assert.equal(f.reads(),1);
 m.useGame.getState().grantCoins(9);assert.equal(f.raw(),raw);assert.equal(f.writes(),0);
});
