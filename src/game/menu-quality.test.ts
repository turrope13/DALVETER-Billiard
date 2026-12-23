import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import {createQualitySession,initializeMenuQuality,readGlBudgetLimit,releaseLostShadow,isMenuQuality} from './menu-quality.ts';
const source=readFileSync(new URL('./view.ts',import.meta.url),'utf8');
const start=source.indexOf('  function selectMenuQuality('),end=source.indexOf('  const actions: TableApi',start);
const menu=()=>{assert.ok(start>0&&end>start);return stripTypeScriptTypes(source.slice(start,end))};
function fixture(){const g=`let dead=false,phase='attract',mode=null,qualitySession=null,layoutDirty=false,lastDpr=2,physicalLost=false,limits=4096,reads=0,shadow=512;
const state={screen:'menu',phase:'attract',mode:null,graphicsPaused:false,menuQuality:'standard',patch(p){Object.assign(this,p)}},graphics={running:true};const useGame={getState:()=>state};
const gl={MAX_RENDERBUFFER_SIZE:1,MAX_TEXTURE_SIZE:2,MAX_VIEWPORT_DIMS:3,isContextLost:()=>physicalLost,getParameter:k=>{reads++;return k===3?new Int32Array([limits,limits]):limits}};
const renderer={getContext:()=>gl,shadowMap:{enabled:true}},spot={castShadow:true,shadow:{mapSize:{set:(w,h)=>{if(w!==h)throw Error();shadow=w}}}};
const standardShadow=512,window={devicePixelRatio:2},navigator={hardwareConcurrency:8},canvas={clientWidth:390,clientHeight:844};
${menu()}
return {select:selectMenuQuality,state,graphics,canvas,close:(p,m)=>{phase=p;mode=m},lose:v=>physicalLost=v,dead:()=>dead=true,limit:n=>limits=n,get:()=>({reads,shadow,enabled:renderer.shadowMap.enabled,cast:spot.castShadow,selection:state.menuQuality,tier:qualitySession?.tier??null,layoutDirty})}`;
return new Function('createQualitySession','readGlBudgetLimit','isMenuQuality',g)(createQualitySession,readGlBudgetLimit,isMenuQuality);}
test('menu selection: opt in, return to original shadow, no GL capability probe by default',()=>{const f=fixture();f.select('standard');assert.equal(f.get().reads,0);f.select('high');assert.deepEqual(f.get(),{reads:3,shadow:1024,enabled:true,cast:true,selection:'high',tier:'high',layoutDirty:true});f.select('low');assert.equal(f.get().cast,false);assert.equal(f.get().enabled,false);f.select('standard');assert.equal(f.get().tier,null);assert.equal(f.get().shadow,512);assert.equal(f.get().enabled,true);assert.equal(f.get().cast,true);assert.equal(f.get().reads,6)});
for(const p of ['aim','hand','stroke','shot','pass','replay','over','ai'])test('cannot switch in '+p+' even if UI disagrees',()=>{const f=fixture();f.close(p,null);f.select('low');assert.equal(f.get().reads,0);assert.equal(f.state.menuQuality,'standard');const s=fixture();s.state.phase=p;s.select('low');assert.equal(s.get().reads,0)});
test('reject stale, paused, untrusted, hidden or unmeasurable requests',()=>{for(const modify of [(f:any)=>f.dead(),(f:any)=>f.close('attract','practice'),(f:any)=>f.state.mode='practice',(f:any)=>f.state.screen='shop',(f:any)=>f.state.graphicsPaused=true,(f:any)=>f.graphics.running=false,(f:any)=>f.lose(true)]){const f=fixture();modify(f);f.select('high');assert.equal(f.get().reads,0);assert.equal(f.state.menuQuality,'standard')}const f=fixture();f.select('__proto__');assert.equal(f.get().reads,0);f.canvas.clientWidth=0;f.select('low');assert.equal(f.get().enabled,true);assert.equal(f.state.menuQuality,'standard');f.canvas.clientWidth=390;f.limit(0);f.select('high');assert.equal(f.state.menuQuality,'standard')});
const env={width:390,height:844,devicePixelRatio:2,logicalCores:8,limit:4096};
for(const [choice,ratio,shadow] of [['low',1,0],['medium',1.25,512],['high',1.75,1024],['adaptive',1.25,512]] as const) {
 test('workload and restored limits: '+choice,()=>{
  const tier=createQualitySession(choice,env)!;assert.equal(tier.plan(390,844,2),ratio);assert.equal(tier.shadowMapSize,shadow);
  assert.equal(tier.plan(844,390,2),ratio);assert.equal(tier.plan(0,844,2),null);assert.equal(tier.plan(390,844,2,null),null);
  if(shadow) assert.equal(tier.plan(390,844,2,shadow-1),null);
  const clamp=tier.plan(3500,1800,3,1024)!;assert.ok(clamp>0 && Math.floor(3500*clamp)<=1024);assert.equal(tier.plan(3500,1800,3),clamp);
  assert.equal(tier.shadowMapSize,shadow);
 });
}
test('adaptive is picked once against hints; geometry/orientation and subsequent resize do not reselect tier',()=>{
 const a=createQualitySession('adaptive',env)!;assert.equal(a.tier,'medium');a.plan(1800,900,2);assert.equal(a.tier,'medium');
 assert.equal(createQualitySession('adaptive',{...env,width:2400,height:1000})!.tier,'high');
 assert.equal(createQualitySession('adaptive',{...env,width:340})!.tier,'low');assert.equal(createQualitySession('adaptive',{...env,logicalCores:2})!.tier,'low');
 assert.equal(createQualitySession('high',{...env,limit:512})!.shadowMapSize,0);
});
test('extreme aspect, fractional DPR, unusable bounds, live caps and precision stay bounded',()=>{
 const q=createQualitySession('medium',env)!;assert.equal(q.plan(100,100,.5),.5);assert.equal(q.plan(1,1,NaN),1);assert.equal(q.plan(1,100_000,1),null);
 for(const w of [360,4000,16000])for(const h of [780,8600,20000]){const r=q.plan(w,h,4)!;assert.ok(Math.floor(w*r)*Math.floor(h*r)<=2_500_000);assert.ok(Math.floor(w*r)<=4096 && Math.floor(h*r)<=4096)}
 for(const limit of [undefined,0,Infinity,1.1])assert.equal(createQualitySession('low',{...env,limit:limit as number}),null);
 let reads=0;const gl={MAX_RENDERBUFFER_SIZE:34024,MAX_TEXTURE_SIZE:3379,MAX_VIEWPORT_DIMS:3386,isContextLost:()=>false,getParameter:(key:number)=>{reads++;return key===3386?new Int32Array([2048,1024]):4096}} as const;
 assert.equal(readGlBudgetLimit(gl),1024);assert.equal(reads,3);assert.equal(readGlBudgetLimit({...gl,isContextLost:()=>true}),null);assert.equal(reads,3);
 assert.equal(readGlBudgetLimit({...gl,getParameter:()=>{throw Error()}}),null);
});

test('release shadow generation exactly once and only on a native-lost context',()=>{
 let releases=0;const gen1={}, config={map:gen1 as object|null,mapPass:null as object|null,dispose:()=>{releases++}};
 releaseLostShadow(config,false);assert.equal(config.map,gen1);assert.equal(releases,0);
 releaseLostShadow(config,true);assert.equal(config.map,null);assert.equal(config.mapPass,null);assert.equal(releases,1);
 releaseLostShadow(config,true);assert.equal(releases,1);
 const gen2={};config.map=gen2;releaseLostShadow(config,false);assert.equal(config.map,gen2);assert.equal(releases,1);
 config.map=null;config.mapPass={};releaseLostShadow(config,true);assert.equal(config.mapPass,null);assert.equal(releases,2);
});

test('a same-page idle remount restores the selection from real fresh limits or reverts explicitly',()=>{
 let reads=0;
 const read=()=>{reads++;return 2048};
 assert.deepEqual(initializeMenuQuality("standard",env,read),{choice:"standard",session:null});assert.equal(reads,0);
 assert.deepEqual(initializeMenuQuality("__proto__",env,read),{choice:"standard",session:null});assert.equal(reads,0);
 const low=initializeMenuQuality("low",env,read);assert.equal(low.choice,"low");assert.equal(low.session?.shadowMapSize,0);assert.equal(low.session?.plan(390,844,2),1);
 const high=initializeMenuQuality("high",env,read);assert.equal(high.choice,"high");assert.equal(high.session?.shadowMapSize,1024);assert.equal(reads,2);
 assert.deepEqual(initializeMenuQuality("medium",env,()=>null),{choice:"standard",session:null});
 assert.deepEqual(initializeMenuQuality("adaptive",{...env,width:0},read),{choice:"standard",session:null});
});
// Actual source startup must configure the new renderer as well as reconcile the store.
const initStart=source.indexOf("  const standardShadow ="),initEnd=source.indexOf("  spot.shadow.bias",initStart),publishStart=source.indexOf("  if (initialQuality.choice!==rememberedChoice)"),publishEnd=source.indexOf("  return Object.assign(() =>",publishStart);
test('fresh runtime installs matching shadow and color policy; fallback cannot leave a stale UI choice',()=>{
 assert.ok(initStart>0&&initEnd>initStart&&publishStart>0&&publishEnd>publishStart);
 const actualInit=stripTypeScriptTypes(source.slice(initStart,initEnd)),actualPublish=stripTypeScriptTypes(source.slice(publishStart,publishEnd));
 const startup=new Function('initializeMenuQuality','readGlBudgetLimit','choice','limit',`let size=512;const window={innerWidth:390,devicePixelRatio:2},navigator={hardwareConcurrency:8},canvas={clientWidth:390,clientHeight:844},state={menuQuality:choice,patch(p){Object.assign(this,p)}},useGame={getState:()=>state};const shadowMapSize=()=>512,qualityFor=()=>1,renderer={getContext:()=>({limit}),shadowMap:{enabled:true}},spot={castShadow:true,shadow:{mapSize:{set:(x,y)=>{if(x!==y)throw Error();size=x}}}};${actualInit}
${actualPublish}
return {choice:state.menuQuality,enabled:renderer.shadowMap.enabled,cast:spot.castShadow,size,dpr:qualitySession?.plan(390,844,2)??null}`);
 const run=(choice:string,limit:number|null)=>startup(initializeMenuQuality,(gl:{limit:number|null})=>gl.limit,choice,limit);
 assert.deepEqual(run("low",4096),{choice:"low",enabled:false,cast:false,size:512,dpr:1});
 assert.deepEqual(run("high",4096),{choice:"high",enabled:true,cast:true,size:1024,dpr:1.75});
 assert.deepEqual(run("high",null),{choice:"standard",enabled:true,cast:true,size:512,dpr:null});
});
