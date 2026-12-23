import test from "node:test";
import assert from "node:assert/strict";
import { encodeProfile, decodeProfile, ProfileCodecError, type ProfileV1 } from "./profile-codec.ts";

const now=Date.parse("2026-12-23T12:00:00Z");
const base:ProfileV1={coins:17,cue:"ash",felt:"club",ownedCues:["ash"],ownedFelts:["club"],volume:0.5,
  shake:true,haptic:true,camera:"over",wins:1,losses:1,streak:1,bestStreak:1,lastDaily:"",lastChalk:0,difficulty:"club",callPocket:false,dailyBest:4};
const encode=(s:string)=>new TextEncoder().encode(s);
const valid=encodeProfile(base,now), text=new TextDecoder().decode(valid), legacy=JSON.stringify(base);
const checkReject=(s:string,allowLegacyV1=false,code="json")=>assert.throws(
  ()=>decodeProfile(encode(s),{nowMs:now,allowLegacyV1}),
  err=>err instanceof ProfileCodecError&&err.code===code,
);
test("duplicate envelope version, format and profile keys rejected even when values agree",()=>{
 for(const bad of [
   text.replace('"version": 1','"version": 1, "version": 1'),
   text.replace('"format": "dalveter-billiard-profile"','"format": "other", "format": "dalveter-billiard-profile"'),
   text.replace('"profile": {','"profile": {}, "profile": {'),
 ])checkReject(bad);
});
test("duplicate nested profile member rejected instead of accepting last coins",()=>{
 checkReject(text.replace('"coins": 17','"coins": 17, "coins": 999'));
 checkReject(text.replace('"coins": 17','"coins": 17, "coins": 17'));
});
test("escaped member names are compared after JSON decoding, in either order",()=>{
 checkReject(text.replace('"coins": 17','"coins": 17, "\\u0063oins": 999'));
 checkReject(text.replace('"coins": 17','"co\\u0069ns": 999, "coins": 17'));
 checkReject(text.replace('"profile": {','"pr\\u006ffile": {}, "profile": {'));
});
test("duplicates inside object array, nested invalid fields, and prototype-named escaped keys are rejected",()=>{
 for(const x of [
   '{"a":[{"different":0,"different":1}]}',
   '{"a":{"e": {"x":0,"x":1}}}',
   '{"__proto__":{},"\\u005f_proto__":{}}',
   '{"a":{"\\uD83D\\uDE00":0,"😀":1}}',
   '{"a":{"\\\\":0,"\\u005c":1}}',
   '{"a":{"\\\"":0,"\\u0022":1}}',
 ])checkReject(x);
});
test("normal readable JSON, tab/newlines, escaped key spelled once, and reordered fields remain valid",()=>{
 assert.deepEqual(decodeProfile(valid,{nowMs:now}).profile,base);
 const json={profile:base,version:1,format:"dalveter-billiard-profile"};
 const reordered=" \r\n\t"+JSON.stringify(json,null,"\t").replace('"coins"','"co\\u0069ns"')+"\r\n ";
 assert.deepEqual(decodeProfile(encode(reordered),{nowMs:now}).profile,base);
 assert.equal(new TextDecoder().decode(encodeProfile(base,now)),text);
});
test("distinct object scopes allow same property name; unknown schema still fails schema (not duplicate)",()=>{
 checkReject('{"a":{"x":1},"b":{"x":2}}',false,"schema");
 checkReject('{"a":[{"x":1},{"x":2}]}',false,"schema");
 // Apparent key punctuation inside string literals must not affect the scanner.
 checkReject(JSON.stringify({a:'{}[] "x":0, "x":1 }'}),false,"schema");
 checkReject('{"a":{"x":0,"X":1}}',false,"schema");
});
test("ordinary legacy still requires explicit approval; ambiguous legacy never reaches legacy preview",()=>{
 checkReject(legacy,false,"legacy");
 assert.deepEqual(decodeProfile(encode(legacy),{nowMs:now,allowLegacyV1:true}),{profile:base,source:"legacy-v1"});
 const bad=legacy.replace('"coins":17','"coins":17,"\\u0063oins":40');
 checkReject(bad,false);checkReject(bad,true);
});
test("invalid outer grammar, escapes and numbers stay invalid, regardless of apparent duplicate keys",()=>{
 for(const x of ['{"a":1,}','{"a":1,"a":}','{"a":"\\q"}','{"a":-}','{"a":01}','{"a":1}{}','{"a":"line\nfeed"}'])checkReject(x);
});
test("bounded deeply nested arrays/objects do not need a recursive walk",()=>{
 checkReject('['.repeat(8000)+'0'+']'.repeat(8000),false,"schema");
 checkReject('{"a":'.repeat(2000)+'{"x":1,"x":2}'+'}'.repeat(2000));
});

/** Fixed seed and fixtures: explicit property loops, no nondeterministic dependency or fuzz service. */
let rng=0x5ca1ab1e;
function next():number {rng ^= rng<<13; rng ^= rng>>>17; rng ^= rng<<5; return rng>>>0;}
function choose<T>(xs:readonly T[]):T {return xs[next()%xs.length];}
function shuffled<T>(xs:readonly T[]):T[]{
  const out=[...xs];
  for(let i=out.length-1;i>0;i--){const j=next()%(i+1);[out[i],out[j]]=[out[j],out[i]];}
  return out;
}
function spell(key:string,escaped:boolean):string {
  // Full UTF-16 spelling demonstrates escaped quote, slash, control and surrogate keys.
  return escaped?'"'+key.split("").map(c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0")).join("")+'"':JSON.stringify(key);
}
const ws=()=>choose([""," ","\t","\r\n    "]);
function record(entries:readonly [string,string][]):string {
 return "{"+ws()+entries.map(([key,value])=>key+ws()+":"+ws()+value).join(ws()+","+ws())+ws()+"}";
}
const fields=()=>Object.entries(base).map(([field,value])=>[field,JSON.stringify(value)] as [string,string]);
const emit=(pairs:readonly [string,string][])=>record(shuffled(pairs).map(([field,v])=>[spell(field,choose([true,false])),v]));
const envelope=(inner:string,duplicate?:[string,string])=>{
 const entries:[string,string][]=[["format",JSON.stringify("dalveter-billiard-profile")],["version","1"],["profile",inner]];
 if(duplicate)entries.push(duplicate);
 return emit(entries);
};
const canonicalText=new TextDecoder().decode(valid);
test("deterministic property: 256 shuffled, mixed-escape, whitespace-equivalent v1 and legacy payloads",()=>{
 for(let i=0;i<256;i++){
  const raw=emit(fields());
  assert.deepEqual(decodeProfile(encode(envelope(raw)),{nowMs:now}).profile,base);
  assert.deepEqual(decodeProfile(encode(raw),{nowMs:now,allowLegacyV1:true}).profile,base);
  assert.equal(new TextDecoder().decode(encodeProfile(decodeProfile(encode(envelope(raw)),{nowMs:now}).profile,now)),canonicalText);
 }
});
test("deterministic duplicate property: every profile field literal/escaped both orders, raw plus envelope",()=>{
 for(const [key,value] of fields()){
  const other=fields().filter(([k])=>k!==key).map(([k,v])=>[spell(k,choose([true,false])),v] as [string,string]);
  for(const [a,b] of [[spell(key,false),spell(key,true)],[spell(key,true),spell(key,false)],[spell(key,false),spell(key,false)],[spell(key,true),spell(key,true)]]){
   const raw=record([[a,value],...other,[b,value]]);
   assert.equal(Object.keys(JSON.parse(raw)).length,Object.keys(base).length);
   checkReject(raw,false);checkReject(raw,true);checkReject(envelope(raw));
  }
 }
 for(const key of ["format","version","profile"]){
  const inner=emit(fields()), value=key==="format"?JSON.stringify("dalveter-billiard-profile"):key==="version"?"1":inner;
  const fragments:Record<string,string>={format:JSON.stringify("dalveter-billiard-profile"),version:"1",profile:inner};
  const rest=Object.entries(fragments).filter(([k])=>k!==key).map(([k,v])=>[spell(k,false),v] as [string,string]);
  for(const escapedFirst of [true,false]){
   const duplicate=record([[spell(key,escapedFirst),value],...rest,[spell(key,!escapedFirst),value]]);
   assert.equal(Object.keys(JSON.parse(duplicate)).length,3);checkReject(duplicate);
  }
 }
});
test("deterministic nested scope pairs: escaped arbitrary keys including control and surrogate characters",()=>{
 const keys=["",":","{}",'a"b',"an\\escape","\t", "\r\n", "😀", "😀a", "\u0000", "__proto__", "\ud800","\udfff","é","e\u0301","тест"];
 for(const key of keys){
  const single=record([[spell(key,false),"0"]]), alternate=record([[spell(key,true),"1"]]);
  const duplicate=record([[spell(key,false),"0"],[spell(key,true),"1"]]);
  assert.equal(Object.keys(JSON.parse(duplicate)).length,1); // grammar-valid witness: JSON.parse collapsed it
  checkReject('{"a":['+single+','+alternate+']}',false,"schema"); // same name, separate scopes
  checkReject('{"a":['+record([[spell("wrapper",false),duplicate]])+']}');
 }
});
test("exact cap preserves duplicate rejection and valid whitespace; over-cap is rejected before scan",()=>{
 function pad(s:string,cap:number){return s+" ".repeat(cap-encode(s).length);}
 const duplicate=text.replace('"coins": 17','"coins": 17, "\\u0063oins": 17');
 assert.equal(encode(pad(text,16384)).byteLength,16384);
 assert.deepEqual(decodeProfile(encode(pad(text,16384)),{nowMs:now}).profile,base);
 checkReject(pad(duplicate,16384));checkReject(pad(duplicate,16385),false,"size");
});
