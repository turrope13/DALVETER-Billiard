import assert from "node:assert/strict";
import test from "node:test";
import { encodeProfile, decodeProfile, type ProfileV1 } from "./profile-codec.ts";

// A missing feature must produce a RED assertion, not silently skip the tests.
const modulePath = new URL("./derived-achievements.ts", import.meta.url);
const feature: typeof import("./derived-achievements.ts") | null = await import(modulePath.href).catch(error => {
  if (error?.code === "ERR_MODULE_NOT_FOUND" && error.url === modulePath.href) return null;
  throw error;
});
function assess(input: unknown) {
  assert.ok(feature, "derived achievements evaluator is not implemented");
  return feature.deriveProgression(input);
}
const NOW = Date.parse("2026-12-23T12:00:00Z");
const base: ProfileV1 = {
  coins: 260, cue: "ash", felt: "club", ownedCues: ["ash"], ownedFelts: ["club"], volume: 0.75,
  shake: true, haptic: true, camera: "over", wins: 0, losses: 0, streak: 0, bestStreak: 0,
  lastDaily: "", lastChalk: 0, difficulty: "club", callPocket: false, dailyBest: 0,
};
type Assessment = ReturnType<typeof assess>;
function badge(view: Assessment, id: string) {
  const b = view.achievements.find(item => item.id === id);
  assert.ok(b, id);
  return b;
}
const earned = (view: Assessment) => view.achievements.filter(item => item.state === "earned").map(item => item.id);

// A new profile's base inventory is not an acquisition; a dailyBest of zero is not a fast record.
test("new profile starts all 13 cosmetic milestones pending with honest empty statistics", () => {
  const progress = assess(base);
  assert.deepEqual(progress.metrics, {
    wins: 0, losses: 0, recordedResults: "0", winRateTenths: null,
    streak: 0, bestStreak: 0, dailyBest: 0, cues: 1, felts: 1,
  });
  assert.equal(progress.achievements.length, 13);
  assert.equal(progress.earnedCount, 0);
  assert.equal(progress.unavailableCount, 0);
  assert.ok(progress.achievements.every(item => item.state === "pending"));
  assert.deepEqual(badge(progress, "first-cue-collection").progress, { kind: "at-least", current: 1, target: 2 });
  assert.deepEqual(badge(progress, "daily-record-ten").progress, { kind: "at-most", current: null, target: 10 });
});

// Each threshold must change only at the literal recorded count, with capped display progress.
test("recorded wins milestones use 1, 10 and 50 exact boundaries without attributing mode", () => {
  for (const [wins, ids] of [
    [0, []], [1, ["recorded-win-1"]], [9, ["recorded-win-1"]],
    [10, ["recorded-win-1", "recorded-wins-10"]],
    [49, ["recorded-win-1", "recorded-wins-10"]],
    [50, ["recorded-win-1", "recorded-wins-10", "recorded-wins-50"]],
  ] as const) {
    const v = assess({ ...base, wins, streak: wins, bestStreak: wins });
    assert.deepEqual(earned(v).filter(id => id.startsWith("recorded-win")), ids, String(wins));
    if (wins === 50) assert.deepEqual(badge(v, "recorded-win-1").progress, { kind:"at-least",current:1,target:1 });
  }
});
test("recorded result milestones include both wins and losses but no invented untracked matches", () => {
  const a = assess({ ...base, wins: 2, losses: 2, streak: 0, bestStreak: 2 });
  const b = assess({ ...base, wins: 2, losses: 3, streak: 0, bestStreak: 2 });
  const c = assess({ ...base, wins: 2, losses: 22, streak: 0, bestStreak: 2 });
  const d = assess({ ...base, wins: 2, losses: 23, streak: 0, bestStreak: 2 });
  assert.equal(badge(a,"recorded-results-5").state,"pending");
  assert.equal(badge(b,"recorded-results-5").state,"earned");
  assert.equal(badge(c,"recorded-results-25").state,"pending");
  assert.equal(badge(d,"recorded-results-25").state,"earned");
  assert.equal(d.metrics.recordedResults,"25");
});
test("win rate is rounded to tenths of one percent using only recorded outcomes", () => {
  for (const [wins,losses,expected] of [[1,2,333],[2,1,667],[0,9,0],[7,0,1000],[1,15,63],[19,21,475]]) {
    const v=assess({...base,wins,losses});
    assert.equal(v.metrics.winRateTenths,expected);
  }
});
test("maximum safe counters produce exact total strings and bounded progress without unsafe-number overflow", () => {
  const max=Number.MAX_SAFE_INTEGER;
  const v=assess({...base,wins:max,losses:max,streak:1,bestStreak:max-1});
  assert.equal(v.metrics.recordedResults,"18014398509481982");
  assert.equal(v.metrics.winRateTenths,500);
  const odd=assess({...base,wins:max,losses:max-1,streak:1,bestStreak:max-1});
  assert.equal(odd.metrics.recordedResults,"18014398509481981");
  assert.equal(odd.metrics.winRateTenths,500);
  assert.deepEqual(badge(v,"recorded-results-25").progress,{kind:"at-least",current:25,target:25});
  assert.equal(badge(v,"best-streak-5").state,"earned");
});
test("best streak milestones survive an ordinary recorded loss but still respect winning boundaries", () => {
  const low=assess({...base,wins:5,losses:1,streak:2,bestStreak:3});
  const high=assess({...base,wins:5,losses:1,streak:0,bestStreak:5});
  assert.equal(badge(low,"best-streak-3").state,"earned");
  assert.equal(badge(low,"best-streak-5").state,"pending");
  assert.equal(badge(high,"best-streak-5").state,"earned");
  assert.equal(high.metrics.streak,0);
});
test("impossible imported streak facts are unavailable; independent recorded win badges remain valid", () => {
  for(const [wins,losses,streak,bestStreak] of [[0,0,0,5],[2,1,1,3],[5,1,4,3],[8,0,1,4],[10,1,1,3],[4,2,0,0]]) {
    const v=assess({...base,wins,losses,streak,bestStreak});
    assert.equal(v.metrics.bestStreak,null,JSON.stringify([wins,losses,streak,bestStreak]));
    assert.equal(v.metrics.streak,null);
    assert.equal(badge(v,"best-streak-3").state,"unavailable");
    assert.equal(badge(v,"best-streak-5").progress.current,null);
    assert.equal(badge(v,"recorded-win-1").state,wins>0?"earned":"pending");
  }
});
test("small streak consistency matches every independently enumerated chronological win/loss sequence", () => {
  const possible=new Set<string>();
  for(let n=0;n<=10;n++) for(let bits=0;bits<2**n;bits++){
    let wins=0,streak=0,best=0;
    for(let i=0;i<n;i++) {if(bits&(1<<i)){wins++;streak++;best=Math.max(best,streak);}else streak=0;}
    possible.add([wins,n-wins,streak,best].join(","));
  }
  let compared=0;
  for(let wins=0;wins<=5;wins++)for(let losses=0;losses<=5;losses++)
    for(let streak=0;streak<=wins+1;streak++)for(let best=0;best<=wins+1;best++){
      const v=assess({...base,wins,losses,streak,bestStreak:best});
      const key=[wins,losses,streak,best].join(",");
      assert.equal(v.metrics.bestStreak!==null,possible.has(key),key);compared++;
    }
  assert.equal(compared,834);
});
test("positive daily record qualifies, zero does not; the ten-shot milestone uses lower-is-better evidence",()=>{
  for(const [dailyBest,record,fast] of [[0,"pending","pending"],[11,"earned","pending"],[10,"earned","earned"],[1,"earned","earned"] as const]){
    const v=assess({...base,dailyBest});
    assert.equal(badge(v,"daily-record").state,record);
    assert.equal(badge(v,"daily-record-ten").state,fast);
  }
  assert.deepEqual(badge(assess({...base,dailyBest:11}),"daily-record-ten").progress,{kind:"at-most",current:11,target:10});
});
test("daily collection/date, virtual points, mode and current result do not fabricate achievement evidence",()=>{
  const rich=assess({...base,coins:Number.MAX_SAFE_INTEGER,lastDaily:"2026-12-23",lastChalk:NOW,
    mode:"eight",result:{win:true},stakeOn:true,difficulty:"sharp",callPocket:true,shots:900,pots:600});
  assert.deepEqual(rich,assess(base));
});
test("cue and felt collection milestones use unique known V1 membership, not equip changes or arbitrary list length",()=>{
  const second=assess({...base,ownedCues:["ash","brass"],cue:"brass",ownedFelts:["club","burgundy"],felt:"burgundy"});
  assert.deepEqual(earned(second),["first-cue-collection","first-felt-collection"]);
  const all=assess({...base,ownedCues:["ivory","ash","ebony","brass"],cue:"ivory",
    ownedFelts:["midnight","tournament","club","burgundy"],felt:"midnight"});
  assert.deepEqual(earned(all),["first-cue-collection","full-cue-collection","first-felt-collection","full-felt-collection"]);
  const swapped=assess({...base,ownedCues:["ash","brass"],ownedFelts:["club","burgundy"]});
  assert.deepEqual(second,swapped);
});
test("invalid or sparse inventories suppress their own badges, not unrelated valid progress",()=>{
  const invalid:[unknown,unknown][]=[
    [[], "ash"], [["brass"],"brass"], [["ash","ash"],"ash"], [["ash","unknown"],"ash"],
    [["ash","brass"],"ivory"], [["ash",null],"ash"], [["ash","brass","ivory","ebony","ash"],"ash"],
    ["ash","ash"], [new Array(2),"ash"],
  ];
  for(const [ownedCues,cue] of invalid){
    const v=assess({...base,wins:1,streak:1,bestStreak:1,ownedCues,cue});
    assert.equal(v.metrics.cues,null);assert.equal(badge(v,"first-cue-collection").state,"unavailable");
    assert.equal(badge(v,"recorded-win-1").state,"earned");assert.equal(badge(v,"first-felt-collection").state,"pending");
  }
  for(const ownedFelts of [["tournament"],["club","club"],["club","midnight","not-a-felt"],{club:true}]){
    const v=assess({...base,ownedFelts});assert.equal(badge(v,"full-felt-collection").state,"unavailable");
    assert.equal(v.metrics.cues,1);
  }
});
test("coercion or invalid counters cannot grant derived medals",()=>{
  for(const bad of ["50",50.5,-1,Infinity,NaN,null,undefined,true,Number.MAX_SAFE_INTEGER+1]){
    const v=assess({...base,wins:bad,dailyBest:bad});
    assert.equal(v.metrics.wins,null);assert.equal(v.metrics.recordedResults,null);assert.equal(v.metrics.winRateTenths,null);
    assert.equal(v.metrics.dailyBest,null);
    assert.equal(badge(v,"recorded-win-1").state,"unavailable");assert.equal(badge(v,"daily-record-ten").state,"unavailable");
    assert.equal(badge(v,"first-cue-collection").state,"pending");
  }
});
test("one invalid losses field prevents rate and result-count claims while a valid wins count remains usable",()=>{
  const v=assess({...base,wins:10,losses:"0",streak:10,bestStreak:10});
  assert.equal(v.metrics.recordedResults,null);assert.equal(v.metrics.winRateTenths,null);
  assert.equal(badge(v,"recorded-wins-10").state,"earned");
  assert.equal(badge(v,"recorded-results-5").state,"unavailable");
  assert.equal(badge(v,"best-streak-5").state,"unavailable");
});
test("unknown/inherited fields and accessors do not fabricate facts or invoke getters",()=>{
  let getCalls=0;
  const hostile=Object.assign({},base);
  Object.defineProperty(hostile,"wins",{get(){getCalls++;return 50;}});
  const arr=["ash","brass"];
  Object.defineProperty(arr,"1",{get(){getCalls++;return "brass";}});
  hostile.ownedCues=arr as ProfileV1["ownedCues"];
  const v=assess(hostile);
  assert.equal(getCalls,0);assert.equal(v.metrics.wins,null);assert.equal(v.metrics.cues,null);
  assert.equal(assess(Object.create({...base,wins:50})).unavailableCount,13);
  for(const unknown of [null,undefined,123,[],Proxy.revocable({},{}).proxy]) {
    const assessment=assess(unknown);assert.equal(assessment.unavailableCount,13);assert.equal(assessment.earnedCount,0);
  }
  const dead=Proxy.revocable({},{});dead.revoke();
  assert.equal(assess(dead.proxy).unavailableCount,13);
});
test("strict ProfileV1 envelope and explicit raw legacy import yield identical derived facts; no achievements/reward serialization",()=>{
  const source:ProfileV1={...base,coins:0,wins:12,losses:2,streak:1,bestStreak:6,dailyBest:5,ownedCues:["ash","ebony"],cue:"ebony"};
  const encoded=encodeProfile(source,NOW);
  const a=decodeProfile(encoded,{nowMs:NOW}).profile;
  const legacy=new TextEncoder().encode(JSON.stringify(source));
  assert.throws(()=>decodeProfile(legacy,{nowMs:NOW}),/Legacy/);
  const b=decodeProfile(legacy,{nowMs:NOW,allowLegacyV1:true}).profile;
  assert.deepEqual(assess(a),assess(b));
  const awarded=earned(assess(a));
  assert.deepEqual(awarded,["recorded-results-5","recorded-win-1","recorded-wins-10","best-streak-3","best-streak-5","daily-record","daily-record-ten","first-cue-collection"]);
  assert.deepEqual(encodeProfile(a,NOW),encoded);
  const exported=JSON.parse(new TextDecoder().decode(encoded));
  assert.equal(Object.keys(exported.profile).length,18);
  assert.equal(exported.profile.coins,0);
  assert.equal("achievements" in exported.profile,false);
  const corrupt={...source,ownedCues:["ash","ash"]};
  assert.throws(()=>decodeProfile(new TextEncoder().encode(JSON.stringify({format:"dalveter-billiard-profile",version:1,profile:corrupt})),{nowMs:NOW}),/Invalid/);
});
test("evaluation is immutable, deterministic and profile replacement may remove old derived milestones",()=>{
  const initial:ProfileV1={...base,wins:50,losses:0,streak:50,bestStreak:50,ownedCues:["ash","brass"],cue:"brass"};
  const before=JSON.stringify(initial);
  Object.freeze(initial.ownedCues);Object.freeze(initial.ownedFelts);Object.freeze(initial);
  const first=assess(initial);const again=assess(initial);
  assert.deepEqual(first,again);assert.equal(JSON.stringify(initial),before);
  assert.equal(first.earnedCount,8);
  (first.achievements[0] as unknown as {title:string}).title="tampered presentation";
  assert.notEqual(assess(initial).achievements[0]?.title,"tampered presentation");
  assert.equal(assess(base).earnedCount,0);
});

test("signed JSON zero remains ordinary display zero, not negative progress",()=>{
  const text=JSON.stringify({...base}).replace('"wins":0','"wins":-0').replace('"losses":0','"losses":-0').replace('"streak":0','"streak":-0').replace('"bestStreak":0','"bestStreak":-0').replace('"dailyBest":0','"dailyBest":-0');
  const raw=new TextEncoder().encode(text);
  const loaded=decodeProfile(raw,{nowMs:NOW,allowLegacyV1:true}).profile;
  assert.ok(Object.is(loaded.wins,-0));
  assert.deepEqual(assess(loaded),assess(base));
});
