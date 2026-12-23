import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const storeURL=pathToFileURL(resolve(root,'src/game/store.ts')).href;
const {encodeProfile,decodeProfile}=await import(pathToFileURL(resolve(root,'src/game/profile-codec.ts')).href);
const KEY='dalveter-billiard-v1';
const old={coins:777,cue:'ash',felt:'club',ownedCues:['ash'],ownedFelts:['club'],volume:.5,shake:true,haptic:true,camera:'over',wins:3,losses:2,streak:1,bestStreak:2,lastDaily:'',lastChalk:0,difficulty:'club',callPocket:false,dailyBest:5};
const incoming={...old,coins:42,cue:'brass',ownedCues:['ash','brass'],haptic:false,volume:0};
let sequence=0;
function fixture(t, raw=JSON.stringify(old)) {
 let deniedRead=false, failWrite=false, writeAttempts=0, writes=0;
 const saveWindow=Object.getOwnPropertyDescriptor(globalThis,'window'),saveStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'window',{value:{},configurable:true});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem(k){assert.equal(k,KEY);if(deniedRead)throw Error('synthetic read denial');return raw},setItem(k,v){assert.equal(k,KEY);writeAttempts++;if(failWrite)throw Error('synthetic quota denial');raw=v;writes++}}});
 t.after(()=>{for(const [k,v] of [['window',saveWindow],['localStorage',saveStorage]]){if(v)Object.defineProperty(globalThis,k,v);else Reflect.deleteProperty(globalThis,k)}});
 return {open:()=>import(storeURL+'?independent-data-qa='+ ++sequence),raw:()=>raw,writes:()=>writes,attempts:()=>writeAttempts,external:(value)=>{raw=value},denyRead:(v)=>{deniedRead=v},failWrite:(v)=>{failWrite=v}};
}
const exportCurrent=mod=>decodeProfile(mod.exportProfileBytes(),{nowMs:Date.now()}).profile;
const profileFile=()=>encodeProfile(incoming,Date.now());
function importIncoming(mod){const p=mod.prepareProfileImport(profileFile());assert.equal(p.ok,true);assert.deepEqual(mod.commitProfileImport(p.preview.token),{ok:true})}
test('two independent store instances: ordinary stale settings write must not erase confirmed profile imported by other tab',async t=>{
 const f=fixture(t),a=await f.open(),b=await f.open();
 importIncoming(a);const saved=f.raw();assert.deepEqual(JSON.parse(saved),incoming);assert.equal(f.writes(),1);
 b.useGame.getState().setVolume(.2);
 assert.equal(f.raw(),saved,'confirmed import replaced by stale tab setting');assert.equal(f.attempts(),1,'must not even attempt stale disk write');
 assert.notEqual(b.useGame.getState().storageStatus,'ready','unsaved stale tab cannot claim durable state');
 const unsaved=exportCurrent(b);assert.equal(unsaved.volume,.2);assert.equal(unsaved.coins,777);assert.deepEqual(unsaved.ownedCues,['ash']);
 assert.equal(b.prepareProfileImport(profileFile()).ok,false,'stale tab cannot import over new durable state');
 a.useGame.getState().setVolume(.3);assert.equal(f.writes(),2);assert.deepEqual(JSON.parse(f.raw()),{...incoming,volume:.3});
 const reloadedB=await f.open();assert.equal(reloadedB.useGame.getState().coins,42);assert.equal(reloadedB.useGame.getState().cue,'brass');
 reloadedB.useGame.getState().setHaptic(true);assert.deepEqual(JSON.parse(f.raw()),{...incoming,volume:.3,haptic:true});
 a.useGame.getState().setShake(false);assert.equal(f.writes(),3,'former writer now stale after another refreshed tab changed setting');
});
test('ordinary persistence: deleted/replaced external record is not recreated/overwritten by stale tab',async t=>{
 const f=fixture(t),s=await f.open();f.external(null);s.useGame.getState().grantCoins(10);
 assert.equal(f.raw(),null);assert.equal(f.attempts(),0);assert.notEqual(s.useGame.getState().storageStatus,'ready');assert.equal(exportCurrent(s).coins,787);
});
test('ordinary persistence: unreadable after a valid load fails closed; recovers only if same durable bytes',async t=>{
 const f=fixture(t),s=await f.open(),original=f.raw();f.denyRead(true);s.useGame.getState().setVolume(.2);assert.equal(f.raw(),original);assert.equal(f.attempts(),0);assert.notEqual(s.useGame.getState().storageStatus,'ready');assert.equal(exportCurrent(s).volume,.2);
 f.denyRead(false);s.useGame.getState().setHaptic(false);assert.deepEqual(JSON.parse(f.raw()),{...old,volume:.2,haptic:false});assert.equal(s.useGame.getState().storageStatus,'ready');
});
test('first write on genuinely missing initial record and retry after quota failure preserve memory',async t=>{
 const f=fixture(t,null),s=await f.open();f.failWrite(true);s.useGame.getState().grantCoins(10);assert.equal(f.raw(),null);assert.equal(exportCurrent(s).coins,270);assert.notEqual(s.useGame.getState().storageStatus,'ready');
 f.failWrite(false);s.useGame.getState().setVolume(.9);assert.equal(JSON.parse(f.raw()).coins,270);assert.equal(JSON.parse(f.raw()).volume,.9);assert.equal(s.useGame.getState().storageStatus,'ready');
});
test('original C3 guard: initial read denied never permits later write/import in same session',async t=>{
 const f=fixture(t);f.denyRead(true);const s=await f.open();assert.equal(s.useGame.getState().storageStatus,'session-only');f.denyRead(false);s.useGame.getState().grantCoins(10);assert.equal(f.attempts(),0);assert.equal(s.prepareProfileImport(profileFile()).ok,false);assert.equal(exportCurrent(s).coins,270);assert.deepEqual(JSON.parse(f.raw()),old);
});
