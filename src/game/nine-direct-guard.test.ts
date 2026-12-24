import assert from "node:assert/strict";
import test from "node:test";
import {createBall,canPlace,makeTrack,strike,step,moving,type Ball} from "./physics.ts";
import {chooseShotDetailed,type PlannedShot} from "./ai.ts";
import {shapeShot} from "./difficulty.ts";
import {prepareRivalShot} from "./rival-prepare.ts";
import {SafetyWorkerClient} from "./ai-safety-client.ts";
import {judgeNine,lowestUp} from "./nine.ts";
import {makeHarness} from "./match-flow-harness.ts";
import {runSafetyRequest} from "./ai-safety-protocol.ts";
const cases=[
 {id:7,positions:[[0,0.8117231685854495,-0.1980463543906808],[5,0.06595186114311219,-0.25968563236296177],[6,0.6350886071473361,-0.26730069626122716],[7,-0.5399296573922039,0.0546840188279748],[8,-0.7866535711102188,0.08600788295269013],[9,-0.9628170291893184,-0.061868693791329865]],low:5,first:6,pots:[]},
 {id:5701,positions:[[0,-0.6188070252723993,-0.2571420470997691],[1,0.4427390897087753,-0.28080934362486004],[2,0.43156790859997274,-0.22263895625248553],[3,-0.16012228276580573,-0.12684825466945768],[4,0.5772726986557246,0.07916492432355882],[5,-1.0685986270196737,0.14449239388108254],[6,-0.9464516728743911,-0.15788947055116295],[7,-0.9494835031405092,0.2645249579846859],[8,0.7368564111180604,0.2218328469619155],[9,0.5287532967701555,-0.380151356253773]],low:1,first:1,pots:[1]},
 {id:9746,positions:[[0,-0.9038525179959834,-0.25559139359742405],[2,0.8706474929116667,-0.13061934372410178],[3,-0.32909783625975253,-0.33822823483496905],[4,0.789717092011124,-0.4132833040505648],[5,0.869074503555894,-0.03118642205372453],[6,-0.6674216152355076,-0.3350079698115587],[7,0.73893042370677,0.10776274802163244],[8,0.577975560463965,0.006318453699350357],[9,0.7336132412217558,-0.28684748262166976]],low:2,first:2,pots:[5,2]},
] as const;
function table(c:typeof cases[number]){const balls=Array.from({length:10},(_,i)=>{const a=c.positions.find(a=>a[0]===i);const b=createBall(i,a?.[1]??.56,a?.[2]??0);b.potted=!a;return b});assert.ok(balls.every(b=>b.potted||canPlace(balls.filter(o=>o.id!==b.id),b.x,b.z,false)));assert.equal(lowestUp(balls),c.low);return balls}
function simulate(b:Ball[],plan:PlannedShot){const balls=b.map(b=>({...b})),s=makeTrack();strike(balls[0]!,plan.angle,plan.power,0,0);let ticks=0;for(;ticks<2880;ticks++)if(step(balls,1/240,s)&&!moving(balls))break;assert.ok(ticks<2880);return {s,v:judgeNine({balls,...s})}}
function baseline(b:Ball[],low:number){const choice=chooseShotDetailed(b,null,true,false,false,low);assert.equal(choice?.kind,"direct");return shapeShot(choice!.plan,"sharp",()=>.5)}
async function firstShot(h:ReturnType<typeof makeHarness>){for(let i=0;h.rt.logs.length===0;i++){assert.ok(i<2000);const phase=h.rt.snap().phase;if(phase==='ai'){assert.ok(h.clock.next());await Promise.resolve()}else{assert.ok(phase==='stroke'||phase==='shot');h.rt.tick()}}return h.rt.logs[0]!}
for(const c of cases)test(`sharp nine direct guard exact live callback fixture ${c.id}`,async()=>{const old=Math.random;Math.random=()=>.5;try{
 const balls=table(c),original=baseline(balls,c.low),oldShot=simulate(balls,original);assert.equal(oldShot.s.firstHit,c.first);assert.deepEqual(oldShot.s.potted,c.pots);assert.equal(oldShot.v.foul,c.first!==c.low);
 const h=makeHarness({difficulty:"sharp"});h.rt.fixture(balls,"nine",null,"rival",true);const row=await firstShot(h),job=h.workerJobs[0];console.log(JSON.stringify({fixture:c.id,oldFirst:oldShot.s.firstHit,oldFoul:oldShot.v.foul,liveFirst:row.firstHit,livePots:row.potted,job:job?.request.type??null}));
 assert.ok(job);assert.equal(job.request.type,"verify-direct");assert.ok("original" in job.request);assert.deepEqual(job.request.original,original);assert.deepEqual(job.request.balls,balls);
 assert.equal(job.reply?.type,"verified-direct-result");const result=job.reply?.type==='verified-direct-result'?job.reply.result:null;assert.ok(result&&"plan" in result);assert.ok(result.ticks<=12000&&result.attempts<=48);
 assert.equal(row.firstHit,c.low);assert.equal(row.cuePotted,false);assert.equal(row.foul,null);assert.equal(h.rt.logs.length,1);const expected=c.id===7?result.plan:original;assert.ok(expected);assert.deepEqual(h.strokeInputs[0],{id:0,angle:expected.angle,power:expected.power,spin:0,follow:0});
 if(c.id===7){assert.equal(result.status,'found');assert.deepEqual(row.potted,[]);assert.ok(row.railAfter);assert.equal(row.afterPhase,'aim')}
 else {assert.equal(result.status,'not-ready');assert.deepEqual(row.potted,c.pots);assert.equal(row.afterTurn,'rival')}
 h.rt.menu();
 }finally{Math.random=old}});
test("timeout and late response preserve exact direct baseline in real scheduler, once",async()=>{const old=Math.random;Math.random=()=>.5;try{const c=cases[0]!,balls=table(c),original=baseline(balls,c.low);const h=makeHarness({difficulty:'sharp',policy:'timeout'});h.rt.fixture(balls,'nine',null,'rival',true);const row=await firstShot(h);assert.equal(h.workerJobs[0]?.request.type,'verify-direct');assert.deepEqual(h.workerEvents,['post','terminate','late']);assert.deepEqual(h.strokeInputs,[{id:0,angle:original.angle,power:original.power,spin:0,follow:0}]);assert.equal(row.firstHit,c.first);assert.equal(row.afterPhase,'hand');h.rt.menu()}finally{Math.random=old}});
test("valid original with wrong-looking geometry cannot be overridden by request; invalid shape rejected",()=>{const old=Math.random;Math.random=()=>.5;try{const c=cases[1]!,balls=table(c),original=baseline(balls,c.low);const r=runSafetyRequest({type:'verify-direct',id:10,balls,level:'sharp',original});assert.ok(r?.type==='verified-direct-result');assert.equal(r.result.status,'not-ready');assert.ok(r.result.attempts===1&&r.result.ticks>0&&r.result.ticks<=1440);for(const invalid of [{...original,power:Infinity},{...original,place:{x:0,z:0}},{...original,angle:NaN}])assert.deepEqual(runSafetyRequest({type:'verify-direct',id:11,balls,level:'sharp',original:invalid}),{type:'error',id:11});assert.deepEqual(runSafetyRequest({type:'verify-direct',id:11,balls,level:'club',original}),{type:'error',id:11})}finally{Math.random=old}});

test("the guard cannot authorize a malformed one-trial success and transports a copy of the exact original",async()=>{const old=Math.random;Math.random=()=>.5;try{
 const balls=table(cases[0]!),original=baseline(balls,cases[0]!.low),saved={...original};let request:unknown=null,terminated=0;
 const fake={onmessage:null as Worker["onmessage"],onerror:null as Worker["onerror"],onmessageerror:null as Worker["onmessageerror"],postMessage(p:unknown){request=p},terminate(){terminated++}};
 const w=new SafetyWorkerClient(()=>fake as unknown as Worker);const pending=w.search(balls,"sharp",original,true);original.angle=0;balls[0]!.x=0;
 assert.ok(request&&typeof request==='object'&&'original' in request&&'id' in request);assert.deepEqual(request.original,saved);
 fake.onmessage?.call(fake as unknown as Worker,{data:{type:"verified-direct-result",id:request.id,result:{status:"found",attempts:1,ticks:15,plan:{angle:0,power:.4,place:null}}}} as MessageEvent);
 const res=await pending;assert.equal(res.source,'fallback');assert.deepEqual(res.plan,saved);assert.equal(res.source==='fallback'&&res.reason,'error');assert.equal(terminated,1);
 }finally{Math.random=old}});
test("new path remains limited to settled no-hand Sharp Nine direct risks",()=>{const old=Math.random;Math.random=()=>.5;try{
 const balls=table(cases[0]!);for(const level of ['soft','club'] as const)assert.equal(prepareRivalShot(balls,null,true,false,false,level,true,5).kind,'ready');
 const clean=[createBall(0,-.5,0),createBall(1,0,.2),createBall(9,.8,.2)];assert.equal(prepareRivalShot(clean,null,true,false,false,'sharp',true,1).kind,'ready');
 assert.equal(prepareRivalShot(balls,null,true,true,false,'sharp',true,5).kind,'ready');const movingBalls=balls.map(b=>({...b}));movingBalls[0]!.vx=.01;assert.equal(prepareRivalShot(movingBalls,null,true,false,false,'sharp',true,5).kind,'ready');
 assert.equal(prepareRivalShot(balls,null,true,false,false,'sharp',false,5).kind,'ready');
 }finally{Math.random=old}});
