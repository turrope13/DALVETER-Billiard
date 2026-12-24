import { CHECKPOINT_LIMIT, validVaultRef, validatedCopy, type CheckpointInfo, type VaultAppend, type VaultConnection, type VaultRead, type VaultRef } from './checkpoint-flow.ts';

// Separate from the legacy live-profile key and any automatic save. No delete, put, clear, migration or synchronization.
export const CHECKPOINT_DB='dalveter-billiard-manual-checkpoints', CHECKPOINT_STORE='copies';
type VaultSupport={factory:IDBFactory;uuid:()=>string};
export function checkpointSupport():VaultSupport|null {
  try{
    if(typeof window==='undefined'||!window.isSecureContext||typeof window.indexedDB?.open!=='function'||typeof window.crypto?.randomUUID!=='function')return null;
    return {factory:window.indexedDB,uuid:()=>window.crypto.randomUUID()};
  }catch{return null;}
}
const same=(a:VaultRef|null,b:VaultRef|null)=>a===null?b===null:b!==null&&a.seq===b.seq&&a.lineage===b.lineage;
function row(value:unknown,key:IDBValidKey,now:number){
  if(!validVaultRef(value)||value.seq!==key||!Object.hasOwn(value,'bytes')||Object.keys(value).length!==3)throw new Error('row');
  if(!('bytes' in value)||!(value.bytes instanceof Uint8Array))throw new Error('row bytes');
  const bytes=value.bytes;
  return {ref:{lineage:value.lineage,seq:value.seq},...validatedCopy(bytes,now)};
}
function openDatabase(factory:IDBFactory):Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=factory.open(CHECKPOINT_DB,1);let stopped=false;
    const fail=(why:string)=>{stopped=true;reject(new Error(why));};
    req.onblocked=()=>fail('database-blocked');
    req.onerror=()=>fail(req.error?.name||'open-failed');
    req.onupgradeneeded=e=>{
      if(stopped||e.oldVersion!==0){req.transaction?.abort();return;}
      try{req.result.createObjectStore(CHECKPOINT_STORE);}catch{req.transaction?.abort();}
    };
    req.onsuccess=()=>{
      const db=req.result;if(stopped){db.close();return;}
      if(db.name!==CHECKPOINT_DB||db.version!==1||db.objectStoreNames.length!==1||!db.objectStoreNames.contains(CHECKPOINT_STORE)){db.close();fail('unsupported-schema');return;}
      db.onversionchange=()=>db.close();resolve(db);
    };
  });
}
type Safe=(action:()=>void)=>()=>void;
function run<T>(db:IDBDatabase,mode:'readonly'|'readwrite',body:(s:IDBObjectStore,safe:Safe,done:(value:T)=>void)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    if(db.name!==CHECKPOINT_DB||db.version!==1)throw new Error('unsupported-database');
    const tx=mode==='readwrite'?db.transaction(CHECKPOINT_STORE,mode,{durability:'strict'}):db.transaction(CHECKPOINT_STORE,mode);
    let value:T|undefined,failure:unknown;
    const safe:Safe=f=>()=>{try{f();}catch(e){failure=e;try{tx.abort();}catch{/* completed or already aborting */}};};
    tx.onabort=()=>reject(failure||tx.error||new Error('aborted'));
    tx.oncomplete=()=>failure?reject(failure):value===undefined?reject(new Error('missing-result')):resolve(value);
    safe(()=>{const s=tx.objectStore(CHECKPOINT_STORE);if(s.keyPath!==null||s.autoIncrement||s.indexNames.length!==0)throw new Error('unsupported-schema');body(s,safe,v=>{value=v;});})();
  });
}
/** Scan at most 32 records, verify contiguous lineage and exact codec for every
 * record, within one native transaction. Never repair malformed history. */
function scan(s:IDBObjectStore,safe:Safe,now:number,done:(list:CheckpointInfo[])=>void){
  const list:CheckpointInfo[]=[];const q=s.openCursor();q.onsuccess=safe(()=>{
    const c=q.result;if(!c){done(list);return;}
    const r=row(c.value,c.primaryKey,now);
    if(list.length===CHECKPOINT_LIMIT||r.ref.seq!==list.length+1||(list.length&&list[0].ref.lineage!==r.ref.lineage))throw new Error('lineage');
    list.push({ref:r.ref,profile:r.profile});c.continue();
  });
}
export async function openCheckpointVault(support:VaultSupport):Promise<VaultConnection>{
  const db=await openDatabase(support.factory);
  return {
    close:()=>db.close(),
    list:()=>run<CheckpointInfo[]>(db,'readonly',(s,safe,done)=>scan(s,safe,Date.now(),done)),
    read:async ref=>{
      if(!validVaultRef(ref))throw new Error('reference');const expected={...ref};
      return run<VaultRead>(db,'readonly',(s,safe,done)=>{
        const q=s.get(expected.seq);q.onsuccess=safe(()=>{
          if(q.result===undefined){done({ok:false,reason:'missing'});return;}
          const r=row(q.result,expected.seq,Date.now());done(same(r.ref,expected)?{ok:true,bytes:r.bytes}:{ok:false,reason:'different-lineage'});
        });
      });
    },
    append:async (input,expected)=>{
      if(expected!==null&&!validVaultRef(expected))throw new Error('reference');
      const now=Date.now(),{bytes}=validatedCopy(input,now),before=expected===null?null:{...expected};
      const fresh=before===null?support.uuid():null;
      if(fresh!==null&&!validVaultRef({lineage:fresh,seq:1}))throw new Error('lineage');
      return run<VaultAppend>(db,'readwrite',(s,safe,done)=>scan(s,safe,now,list=>{
        const head=list.at(-1)?.ref??null;
        if(!same(head,before)){done({ok:false,reason:'stale'});return;}
        if(list.length===CHECKPOINT_LIMIT){done({ok:false,reason:'full'});return;}
        const ref={lineage:head?.lineage??fresh!,seq:list.length+1};
        const q=s.add({...ref,bytes},ref.seq);q.onsuccess=safe(()=>{if(q.result!==ref.seq)throw new Error('key');done({ok:true,ref});});
      }));
    },
  };
}
