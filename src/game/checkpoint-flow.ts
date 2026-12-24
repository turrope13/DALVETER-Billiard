import { decodeProfile, MAX_PROFILE_BYTES, type ProfileV1 } from './profile-codec.ts';

export const CHECKPOINT_LIMIT = 32;
export type VaultRef = {lineage:string;seq:number};
export type CheckpointInfo = {ref:VaultRef;profile:ProfileV1};
export type VaultRead = {ok:true;bytes:Uint8Array}|{ok:false;reason:'missing'|'different-lineage'};
export type VaultAppend = {ok:true;ref:VaultRef}|{ok:false;reason:'stale'|'full'};
export type VaultConnection = {close:()=>void;list:()=>Promise<CheckpointInfo[]>;read:(ref:VaultRef)=>Promise<VaultRead>;append:(bytes:Uint8Array,expected:VaultRef|null)=>Promise<VaultAppend>};
export type CheckpointSource = 'memory'|'saved';
export type CheckpointNotice = 'unavailable'|'invalid-source'|'stale'|'full'|'write-failed'|'list-failed'|'read-failed'|'committed';
type Creation = {token:number|null;source:CheckpointSource;profile:ProfileV1};
export type CheckpointState = {status:'closed'|'opening'|'ready'|'busy';entries:readonly CheckpointInfo[];create:Creation|null;selected:CheckpointInfo|null;notice:CheckpointNotice|null};
type Inputs = {isActive:()=>boolean;open:()=>Promise<VaultConnection>;snapshot:(source:CheckpointSource)=>Uint8Array;now?:()=>number};
const empty=():CheckpointState=>({status:'closed',entries:[],create:null,selected:null,notice:null});
export function validVaultRef(v:unknown):v is VaultRef {
  return typeof v==='object'&&v!==null&&'lineage' in v&&'seq' in v&&typeof v.lineage==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v.lineage)&&typeof v.seq==='number'&&Number.isSafeInteger(v.seq)&&v.seq>=1&&v.seq<=CHECKPOINT_LIMIT;
}
const sameRef=(a:VaultRef,b:VaultRef)=>a.lineage===b.lineage&&a.seq===b.seq;
const cloneRef=(r:VaultRef):VaultRef=>({...r});
const cloneProfile=(p:ProfileV1):ProfileV1=>({...p,ownedCues:[...p.ownedCues],ownedFelts:[...p.ownedFelts]});
const cloneInfo=(e:CheckpointInfo):CheckpointInfo=>({ref:cloneRef(e.ref),profile:cloneProfile(e.profile)});
export function validatedCopy(input:Uint8Array,now:number) {
  if(!(input instanceof Uint8Array)||!input.byteLength||input.byteLength>MAX_PROFILE_BYTES)throw new Error('size');
  const bytes=new Uint8Array(input), profile=decodeProfile(bytes,{nowMs:now}).profile;
  return {bytes,profile};
}
/** Local vault is a separate manual recovery aid, not live gameplay authority.
 * Commands never re-capture selected bytes, infer a CAS on localStorage,
 * apply profiles or write automatically. A confirmed async append may finish
 * after UI close; its late acknowledgement is ignored, not reported cancelled.
 */
export class CheckpointFlow {
  private epoch=0;
  private serial=0;
  private connection:VaultConnection|null=null;
  private entries:CheckpointInfo[]=[];
  private plan:{token:number|null;source:CheckpointSource;profile:ProfileV1;bytes:Uint8Array;expected:VaultRef|null}|null=null;
  private selection:{ref:VaultRef;profile:ProfileV1;bytes:Uint8Array}|null=null;
  private listeners=new Set<()=>void>();
  private snapshot:CheckpointState=empty();
  private readonly io:Inputs;
  constructor(io:Inputs){this.io=io;}
  get state(){return this.snapshot;}
  subscribe=(notify:()=>void)=>{this.listeners.add(notify);return ()=>{this.listeners.delete(notify);};};
  getSnapshot=()=>this.snapshot;
  private now(){return (this.io.now??Date.now)();}
  private head(){return this.entries.length?cloneRef(this.entries[this.entries.length-1].ref):null;}
  private publish(status:CheckpointState['status'],notice:CheckpointNotice|null=null){
    this.snapshot={status,notice,entries:this.entries.map(cloneInfo),create:this.plan?{token:this.plan.token,source:this.plan.source,profile:cloneProfile(this.plan.profile)}:null,
      selected:this.selection?{ref:cloneRef(this.selection.ref),profile:cloneProfile(this.selection.profile)}:null};
    for(const f of this.listeners)f();
  }
  private ready(){return this.io.isActive()&&this.snapshot.status==='ready'&&this.connection!==null;}
  private alive(epoch:number){
    if(epoch!==this.epoch)return false;
    if(!this.io.isActive()){this.close();return false;}
    return true;
  }
  private discard(conn:VaultConnection|null){try{conn?.close();}catch{/* connection is retired */}}
  private list(rows:CheckpointInfo[]){
    if(!Array.isArray(rows)||rows.length>CHECKPOINT_LIMIT)throw new Error('bad list');
    const lineage=rows[0]?.ref.lineage;
    if(rows.some((r,i)=>!validVaultRef(r.ref)||r.ref.seq!==i+1||r.ref.lineage!==lineage))throw new Error('bad lineage');
    this.entries=rows.map(cloneInfo);
  }
  close(){this.epoch++;const old=this.connection;this.connection=null;this.plan=null;this.selection=null;this.entries=[];this.discard(old);this.publish('closed');}
  async open(){
    if(!this.io.isActive()||this.snapshot.status!=='closed')return;
    const epoch=++this.epoch;this.publish('opening');let conn:VaultConnection|null=null;
    try{
      conn=await this.io.open();if(!this.alive(epoch)){this.discard(conn);return;}
      this.connection=conn;
      const rows=await conn.list();if(!this.alive(epoch)){if(this.epoch===epoch)this.close();return;}
      this.list(rows);this.publish('ready');
    }catch{if(this.alive(epoch)){this.epoch++;this.connection=null;this.entries=[];this.plan=null;this.selection=null;this.discard(conn);this.publish('closed','unavailable');}else if(this.epoch===epoch)this.close();}
  }
  chooseSource(source:CheckpointSource){
    if(!this.ready())return;
    this.plan=null;this.selection=null;
    if(this.entries.length===CHECKPOINT_LIMIT){this.publish('ready','full');return;}
    try{const copy=validatedCopy(this.io.snapshot(source),this.now());this.plan={...copy,source,token:++this.serial,expected:this.head()};this.publish('ready');}
    catch{this.publish('ready','invalid-source');}
  }
  cancelCreate(){if(!this.ready())return;this.plan=null;this.publish('ready');}
  async refresh(){
    if(!this.ready())return;
    const conn=this.connection!,epoch=this.epoch;this.selection=null;
    if(this.plan)this.plan.token=null;
    this.publish('busy');
    try{const rows=await conn.list();if(!this.alive(epoch))return;this.list(rows);
      if(this.plan&&this.entries.length<CHECKPOINT_LIMIT){this.plan.expected=this.head();this.plan.token=++this.serial;}
      this.publish('ready',this.entries.length===CHECKPOINT_LIMIT?'full':null);
    }catch{if(this.alive(epoch))this.publish('ready','list-failed');}
  }
  async confirmCreate(token:number){
    if(!this.ready()||!this.plan||this.plan.token!==token)return;
    const conn=this.connection!,epoch=this.epoch,plan=this.plan;plan.token=null;
    this.publish('busy');
    try{
      const copy=validatedCopy(plan.bytes,this.now());const result=await conn.append(copy.bytes,plan.expected?cloneRef(plan.expected):null);
      if(!this.alive(epoch))return;
      if(!result.ok){this.publish('ready',result.reason);return;}
      const ref=result.ref;
      if(!validVaultRef(ref)||ref.seq!==(plan.expected?.seq??0)+1||(plan.expected&&ref.lineage!==plan.expected.lineage))throw new Error('bad result');
      this.entries=[...this.entries,{ref:cloneRef(ref),profile:copy.profile}];this.plan=null;this.publish('ready','committed');
    }catch{if(this.alive(epoch))this.publish('ready','write-failed');}
  }
  async select(ref:VaultRef){
    if(!this.ready()||!validVaultRef(ref)||!this.entries.some(r=>sameRef(r.ref,ref)))return;
    const conn=this.connection!,epoch=this.epoch,expected=cloneRef(ref);this.plan=null;this.selection=null;this.publish('busy');
    try{const result=await conn.read(expected);if(!this.alive(epoch))return;
      if(!result.ok){this.publish('ready','read-failed');return;}
      this.selection={ref:expected,...validatedCopy(result.bytes,this.now())};this.publish('ready');
    }catch{if(this.alive(epoch))this.publish('ready','read-failed');}
  }
  selectedBytes(expected:VaultRef){
    if(!this.ready()||!this.selection||!validVaultRef(expected)||!sameRef(expected,this.selection.ref))return null;
    try{return validatedCopy(this.selection.bytes,this.now()).bytes;}
    catch{this.selection=null;this.publish('ready','read-failed');return null;}
  }
}
