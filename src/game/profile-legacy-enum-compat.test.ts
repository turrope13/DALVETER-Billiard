import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { encodeProfile, decodeProfile, type ProfileV1 } from "./profile-codec.ts";

const KEY = "dalveter-billiard-v1";
const known: ProfileV1 = { coins: 777, cue: "brass", felt: "midnight", ownedCues: ["ash", "brass"], ownedFelts: ["club", "midnight"], volume: .5, shake: true, haptic: false, camera: "eye", wins: 3, losses: 1, streak: 1, bestStreak: 2, lastDaily: "", lastChalk: 0, difficulty: "sharp", callPocket: true, dailyBest: 2 };
type Store = typeof import("./store.ts");
let sequence = 0;
function fixture(t: TestContext, initial: string) {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else Reflect.deleteProperty(globalThis, "window");
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage); else Reflect.deleteProperty(globalThis, "localStorage");
  });
  let raw = initial, reads = 0, writes = 0;
  Object.defineProperty(globalThis, "window", { value: { addEventListener() {} }, configurable: true });
  Object.defineProperty(globalThis, "localStorage", { value: {
    getItem(k: string) { assert.equal(k, KEY); reads++; return raw; },
    setItem(k: string, value: string) { assert.equal(k, KEY); writes++; raw = value; },
  }, configurable: true });
  return { open: (): Promise<Store> => import("./store.ts?legacy-enum=" + (++sequence)), raw: () => raw,
    reads: () => reads, writes: () => writes, replace: (value: string) => { raw = value; } };
}
const importFile = () => encodeProfile({ ...known, coins: 42 }, Date.now());
const memory = (m: Store) => decodeProfile(m.exportProfileBytes(), { nowMs: Date.now() }).profile;
const recovery = (m: Store) => {
  const file = m.exportProtectedRawSnapshot(); assert.ok(file.ok);
  assert.throws(() => decodeProfile(file.bytes, { nowMs: Date.now(), allowLegacyV1: true }));
  return JSON.parse(new TextDecoder().decode(file.bytes)) as {format: string; version: number; raw: string};
};

// Unknown string values are observationally indistinguishable from unversioned future IDs.
// Do not guess from spelling, whitespace, catalog position, or whether the item is equipped.
const enumCases: { label: string; fields: Record<string, unknown>; projected: Partial<ProfileV1> }[] = [
  { label: "active cue (without inventory membership)", fields: { cue: "futureCue" }, projected: { cue: "ash" } },
  { label: "active felt", fields: { felt: "futureFelt" }, projected: { felt: "club" } },
  { label: "camera", fields: { camera: "futureCamera" }, projected: { camera: "over" } },
  { label: "difficulty", fields: { difficulty: "futureDifficulty" }, projected: { difficulty: "club" } },
  { label: "inactive cue inventory", fields: { ownedCues: ["ash", "brass", "futureCue"] }, projected: {} },
  { label: "inactive felt inventory", fields: { ownedFelts: ["club", "midnight", "futureFelt"] }, projected: {} },
  { label: "owned and equipped future cue", fields: { cue: "Future", ownedCues: ["ash", "brass", "Future"] }, projected: { cue: "ash" } },
  { label: "ambiguous empty enum", fields: { cue: "" }, projected: { cue: "ash" } },
  { label: "ambiguous whitespace enum", fields: { ownedFelts: ["club", "midnight", " "] }, projected: {} },
  { label: "decoded escaped lone surrogate enum", fields: { difficulty: String.fromCharCode(0xd800) }, projected: { difficulty: "club" } },
];
for (const { label, fields, projected } of enumCases) test(label + ": preserve exact legacy raw, continue known-field play, refuse durable writes/import", async t => {
  const raw = " \n" + JSON.stringify({ ...known, ...fields }, null, 2) + "\n";
  const f = fixture(t, raw), m = await f.open(), g = m.useGame;
  assert.equal(g.getState().storageStatus, "protected");
  assert.equal(f.writes(), 0);
  assert.deepEqual(memory(m), { ...known, ...projected });
  const initialReads = f.reads();
  assert.deepEqual(recovery(m), { format: "dalveter-billiard-raw-recovery", version: 1, raw });
  g.getState().setVolume(.2); g.getState().grantCoins(9);
  assert.equal(g.getState().buyCue("brass"), true);
  assert.equal(g.getState().claimDaily(), true); assert.equal(g.getState().claimDaily(), false);
  assert.equal(g.getState().coins, 936);
  assert.deepEqual(m.prepareProfileImport(importFile()), { ok: false, reason: "protected-profile" });
  assert.deepEqual(m.commitProfileImport(1), { ok: false, reason: "no-preview" });
  assert.equal(memory(m).volume, .2); assert.equal(memory(m).coins, 936);
  assert.equal(g.getState().storageStatus, "protected");
  assert.equal(f.raw(), raw); assert.equal(f.writes(), 0); assert.equal(f.reads(), initialReads);
  assert.deepEqual(recovery(m), { format: "dalveter-billiard-raw-recovery", version: 1, raw });
  const reload = await f.open();
  assert.equal(reload.useGame.getState().storageStatus, "protected");
  assert.deepEqual(memory(reload), { ...known, ...projected });
  assert.equal(f.raw(), raw); assert.equal(f.writes(), 0);
});

test("externally changed storage never replaces remembered ambiguous raw with a misleading snapshot", async t => {
  const raw = JSON.stringify({ ...known, ownedCues: ["ash", "futureCue"] });
  const f = fixture(t, raw), m = await f.open();
  assert.equal(m.useGame.getState().storageStatus, "protected");
  const latest = JSON.stringify({ ...known, coins: 101 }); f.replace(latest);
  const count = f.reads(); m.useGame.getState().grantCoins(9);
  assert.equal(recovery(m).raw, raw); assert.equal(f.reads(), count); assert.equal(f.writes(), 0); assert.equal(f.raw(), latest);
  const saved = m.exportSavedProfileBytes(); assert.ok(saved.ok);
  assert.equal(decodeProfile(saved.bytes, {nowMs:Date.now()}).profile.coins,101);
  assert.equal(f.raw(), latest); assert.equal(f.writes(), 0);
});

test("existing mixed malformed sample has identical working projection, but ambiguous unknown string now prevents automatic repair", async t => {
  // Exact previously supported sample from store-storage.test.ts, including literal 'unknown'.
  const raw = JSON.stringify({coins:"100",cue:"unknown",ownedCues:["brass","brass","unknown",42],felt:"midnight",ownedFelts:{},volume:4,shake:"false",haptic:false,camera:"eye",wins:-1,losses:4,streak:2.5,bestStreak:9,lastDaily:"2026-02-31",lastChalk:null,difficulty:"sharp",callPocket:true,dailyBest:11});
  const f = fixture(t, raw), m = await f.open(), g = m.useGame;
  assert.deepEqual(memory(m), { coins:260,cue:"ash",felt:"club",ownedCues:["ash","brass"],ownedFelts:["club"],volume:.75,shake:true,haptic:false,camera:"eye",wins:0,losses:4,streak:0,bestStreak:9,lastDaily:"",lastChalk:0,difficulty:"sharp",callPocket:true,dailyBest:11 });
  assert.equal(g.getState().buyFelt("club"),true); assert.equal(g.getState().buyCue("brass"),true);
  assert.equal(g.getState().claimDaily(),true); assert.equal(g.getState().coins,410); assert.equal(g.getState().claimDaily(),false);
  assert.equal(g.getState().storageStatus,"protected"); assert.equal(f.raw(),raw); assert.equal(f.writes(),0);
  assert.equal(recovery(m).raw,raw);
});

for (const fields of [
  {coins:777,wins:4,volume:"bad"},
  {coins:"bad",cue:null,ownedCues:["brass","brass",42,null],felt:"midnight",ownedFelts:{},camera:17,difficulty:false,bestStreak:9},
  {coins:777,cue:"brass",ownedCues:["ash"],felt:"midnight",ownedFelts:["club","club"],volume:.4,lastDaily:"2026-02-31"},
  {...known},
]) test("known-only partial, invalid-type or compatible legacy remains writable and importable: " + JSON.stringify(fields).slice(0,80), async t => {
  const raw = JSON.stringify(fields), f = fixture(t, raw), m = await f.open(), g = m.useGame;
  assert.equal(g.getState().storageStatus,"ready"); assert.equal(f.writes(),0);
  assert.deepEqual(m.exportProtectedRawSnapshot(),{ok:false,reason:"not-protected"});
  const before = memory(m); g.getState().setVolume(.3);
  assert.equal(g.getState().storageStatus,"ready"); assert.equal(f.writes(),1);
  assert.deepEqual(JSON.parse(f.raw()),{...before,volume:.3});
  assert.deepEqual(memory(await f.open()),{...before,volume:.3});
  const preview=m.prepareProfileImport(importFile()); assert.ok(preview.ok);
  assert.deepEqual(m.commitProfileImport(preview.preview.token),{ok:true});
  assert.equal(f.writes(),2); assert.equal(JSON.parse(f.raw()).coins,42);
});
