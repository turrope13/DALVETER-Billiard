import { strict as assert } from "node:assert";
import test from "node:test";
import { encodeProfile, type ProfileV1 } from "./profile-codec.ts";

const profile:ProfileV1 = {coins:234,cue:"ash",felt:"club",ownedCues:["ash"],ownedFelts:["club"],volume:.5,shake:true,haptic:true,camera:"over",wins:2,losses:1,streak:1,bestStreak:1,lastDaily:"",lastChalk:0,difficulty:"club",callPocket:false,dailyBest:5};
test("pre-loss import token cannot replace profile after explicit recovery without new preview",async t=>{
 const w=Object.getOwnPropertyDescriptor(globalThis,"window"),s=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
 let raw=JSON.stringify(profile),writes=0;
 Object.defineProperty(globalThis,"window",{value:{},configurable:true});
 Object.defineProperty(globalThis,"localStorage",{value:{getItem:()=>raw,setItem:(_k:string,v:string)=>{writes++;raw=v}},configurable:true});
 t.after(()=>{if(w)Object.defineProperty(globalThis,"window",w);else Reflect.deleteProperty(globalThis,"window");if(s)Object.defineProperty(globalThis,"localStorage",s);else Reflect.deleteProperty(globalThis,"localStorage")});
 const mod=await import("./store.ts");
 const game=mod.useGame,preview=mod.prepareProfileImport(encodeProfile({...profile,coins:42},Date.now()));assert.ok(preview.ok);
 game.getState().patch({graphicsPaused:true});
 game.getState().patch({graphicsPaused:false});
 const result=mod.commitProfileImport(preview.preview.token);assert.equal(result.ok,false,"old token still accepted after recovery");
 assert.equal(writes,0);assert.equal(JSON.parse(raw).coins,profile.coins);assert.equal(game.getState().coins,profile.coins);
 const fresh=mod.prepareProfileImport(encodeProfile({...profile,coins:42},Date.now()));assert.ok(fresh.ok);
 assert.deepEqual(mod.commitProfileImport(fresh.preview.token),{ok:true});assert.equal(writes,1);
});
