import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeProfile, type ProfileV1 } from './profile-codec.ts';
import { checkpointSupport, openCheckpointVault, CHECKPOINT_DB, CHECKPOINT_STORE } from './checkpoint-idb.ts';
const profile:ProfileV1={coins:777,cue:'ash',felt:'club',ownedCues:['ash'],ownedFelts:['club'],volume:.5,shake:true,haptic:true,camera:'over',wins:3,losses:1,streak:1,bestStreak:2,lastDaily:'',lastChalk:0,difficulty:'club',callPocket:false,dailyBest:2};
const bytes=(coins:number)=>encodeProfile({...profile,coins},Date.now()),uuid='53b95639-1597-4954-84cc-382b88524e14';
type Obj={lineage:string;seq:number;bytes:Uint8Array};
// Handwritten host transaction scheduler, modelling serialized operations and rollback.
// This does not claim that Chromium/Android executes these production TypeScript bindings.
function model(){
 const rows=new Map<number,Obj>();const queue:Array<()=>void>=[];let draining=false,closed=0,opens=0,failNext=false,holdAfterRequests:null|(()=>void)=null,requests=0;
 function schedule(action:()=>void){queue.push(action);if(!draining){draining=true;queueMicrotask(()=>{while(queue.length)queue.shift()!();draining=false;});}}
 const db={name:CHECKPOINT_DB,version:1,objectStoreNames:{length:1,contains:(name:string)=>name===CHECKPOINT_STORE},close(){closed++;},transaction(name:string,mode:string,opts:unknown){
   assert.equal(name,CHECKPOINT_STORE);if(mode==='readwrite')assert.deepEqual(opts,{durability:'strict'});
   let abort=false,copy:Map<number,Obj>;const pending:Array<()=>void>=[];
   const tx={error:null as unknown,onabort:()=>{},oncomplete:()=>{},abort(){abort=true;},objectStore(){return os;}};
   function request(operation:()=>unknown){const q={result:undefined as unknown,onsuccess:()=>{}};pending.push(()=>{try{q.result=operation();requests++;q.onsuccess();}catch(e){abort=true;tx.error=e;}});return q;}
   const os={keyPath:null,autoIncrement:false,indexNames:{length:0},get(k:number){return request(()=>structuredClone(copy.get(k)));},add(value:Obj,k:number){assert.equal(mode,'readwrite');return request(()=>{if(copy.has(k))throw new Error('exists');copy.set(k,structuredClone(value));return k;});},openCursor(){let last=0;
     const q={result:undefined as unknown,onsuccess:()=>{}};const advance=()=>{const key=[...copy.keys()].sort((a,b)=>a-b).find(k=>k>=last);requests++;if(key===undefined){q.result=null;q.onsuccess();return;}last=key+1;q.result={primaryKey:key,value:structuredClone(copy.get(key)),continue(){pending.push(advance);}};q.onsuccess();};pending.push(advance);return q;}};
   schedule(()=>{copy=new Map(rows);while(!abort&&pending.length)pending.shift()!();if(mode==='readwrite'&&holdAfterRequests){holdAfterRequests();holdAfterRequests=null;}if(mode==='readwrite'&&failNext){failNext=false;abort=true;tx.error=new Error('flush');}if(abort){tx.onabort();return;}if(mode==='readwrite'){rows.clear();for(const [k,v] of copy)rows.set(k,v);}tx.oncomplete();});return tx;
 }};
 const factory={open(name:string,version:number){opens++;assert.equal(name,CHECKPOINT_DB);assert.equal(version,1);const q={result:db,onsuccess:()=>{}};queueMicrotask(()=>q.onsuccess());return q;}} as unknown as IDBFactory;
 return {rows,open:()=>openCheckpointVault({factory,uuid:()=>uuid}),counts:()=>({closed,opens,requests}),fail:()=>{failNext=true;},observeBeforeComplete:(f:()=>void)=>{holdAfterRequests=f;}};
}

test('SSR or unavailable/denied API is feature-gated without opening a DB',()=>{
 const desc=Object.getOwnPropertyDescriptor(globalThis,'window');try{Reflect.deleteProperty(globalThis,'window');assert.equal(checkpointSupport(),null);let calls=0;
 Object.defineProperty(globalThis,'window',{configurable:true,value:{isSecureContext:true,get indexedDB(){throw new DOMException('synthetic','SecurityError');}}});assert.equal(checkpointSupport(),null);
 Object.defineProperty(globalThis,'window',{configurable:true,value:{isSecureContext:true,indexedDB:{open(){calls++;}},crypto:{randomUUID:()=>uuid}}});assert.ok(checkpointSupport());assert.equal(calls,0);
 }finally{if(desc)Object.defineProperty(globalThis,'window',desc);else Reflect.deleteProperty(globalThis,'window');}
});
test('separate repository admits one serialized expected-empty contender and exact original bytes; separate readback',async()=>{const m=model(),a=await m.open(),b=await m.open(),original=bytes(1),selected=original.slice();const pending=a.append(original,null);original.fill(0);const [one,two]=await Promise.all([pending,b.append(bytes(2),null)]);assert.ok(one.ok);assert.deepEqual(two,{ok:false,reason:'stale'});const r=await b.read(one.ref);assert.ok(r.ok);assert.deepEqual(r.bytes,selected);r.bytes.fill(0);assert.deepEqual(await a.read(one.ref),{ok:true,bytes:selected});assert.equal((await a.list())[0].profile.coins,1);a.close();b.close();assert.equal(m.counts().closed,2);});
test('transaction success awaited, model rollback after add leaves prior record only and no acknowledgement',async()=>{const m=model(),a=await m.open();const r=await a.append(bytes(5),null);assert.ok(r.ok);m.fail();let cleared=false;m.observeBeforeComplete(()=>{assert.equal(m.rows.size,1);assert.equal(cleared,false);});await assert.rejects(a.append(bytes(6),r.ref).then(()=>{cleared=true;}));assert.equal(cleared,false);assert.equal(m.rows.size,1);assert.equal((await a.list())[0].profile.coins,5);});
test('32-slot full vault fails explicitly, older rows survive and malformed lineage blocks any append',async()=>{const m=model(),v=await m.open();let head=null;for(let seq=1;seq<=32;seq++){const r=await v.append(bytes(seq),head);assert.ok(r.ok);head=r.ref;}assert.deepEqual(await v.append(bytes(99),head),{ok:false,reason:'full'});assert.equal((await v.list()).length,32);assert.deepEqual(await v.read({lineage:uuid,seq:1}),{ok:true,bytes:bytes(1)});m.rows.get(2)!.lineage='bad';await assert.rejects(v.list());await assert.rejects(v.append(bytes(100),head));assert.equal(m.rows.size,32);});
test('blocked native open rejects and aborts delayed upgrade or closes delayed success, no lost handle',async()=>{let aborted=0,closed=0;const req={onblocked:()=>{},onerror:()=>{},onupgradeneeded:(_e:{oldVersion:number})=>{},onsuccess:()=>{},transaction:{abort(){aborted++;}},result:{close(){closed++;}}};const factory={open(){return req;}} as unknown as IDBFactory;const p=openCheckpointVault({factory,uuid:()=>uuid});req.onblocked();await assert.rejects(p,/blocked/);req.onupgradeneeded({oldVersion:0});req.onsuccess();assert.equal(aborted,1);assert.equal(closed,1);});
