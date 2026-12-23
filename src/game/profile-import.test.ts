import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { encodeProfile, decodeProfile, type ProfileV1 } from "./profile-codec.ts";

const KEY = "dalveter-billiard-v1";
const old: ProfileV1 = {
  coins: 777, cue: "ash", felt: "club", ownedCues: ["ash"], ownedFelts: ["club"], volume: .5,
  shake: true, haptic: true, camera: "over", wins: 3, losses: 2, streak: 1, bestStreak: 2,
  lastDaily: "", lastChalk: 0, difficulty: "club", callPocket: false, dailyBest: 5,
};
const incoming: ProfileV1 = {
  ...old, coins: 42, cue: "brass", ownedCues: ["ash", "brass"], haptic: false, volume: 0, wins: 0, dailyBest: 0,
};
const file = () => encodeProfile(incoming, Date.now());
let seq = 0;
type Store = typeof import("./store.ts");
function fixture(t: TestContext, denied = false) {
  const savedWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const savedStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let raw: string | null = JSON.stringify(old), attempts = 0, readDenied = denied, writeError: string | null = null;
  const storage = {
    getItem(k: string) { assert.equal(k, KEY); if (readDenied) throw new DOMException("synthetic", "SecurityError"); return raw; },
    setItem(k: string, value: string) {
      assert.equal(k, KEY); attempts++;
      if (writeError) throw new DOMException("synthetic", writeError);
      raw = value;
    },
  };
  Object.defineProperty(globalThis, "window", { value: {}, configurable: true });
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  t.after(() => {
    if (savedStorage) Object.defineProperty(globalThis, "localStorage", savedStorage); else Reflect.deleteProperty(globalThis, "localStorage");
    if (savedWindow) Object.defineProperty(globalThis, "window", savedWindow); else Reflect.deleteProperty(globalThis, "window");
  });
  return {
    load: async (): Promise<Store> => (await import("./store.ts?import-fixture=" + (++seq))),
    raw: () => { assert.notEqual(raw,null); return raw!; }, stored: () => raw, attempts: () => attempts,
    denyRead: (value: boolean) => { readDenied = value; },
    failWrites: (value: string | null) => { writeError = value; },
    otherTab: (value: string | null) => { raw = value; },
  };
}
test("preview does not mutate, commit writes validated data once and does not trust UI copies or original bytes", async t => {
  const f = fixture(t), mod = await f.load(), game = mod.useGame;
  game.getState().toggleStake();
  const before = game.getState(), raw = f.raw(), input = file();
  const result = mod.prepareProfileImport(input);
  assert.ok(result.ok); assert.deepEqual(result.preview.current, old); assert.deepEqual(result.preview.incoming, incoming);
  assert.equal(f.attempts(), 0); assert.equal(f.raw(), raw); assert.equal(game.getState(), before);
  result.preview.incoming.coins = 9000;
  result.preview.incoming.ownedCues.push("ivory");
  result.preview.current.coins = 1;
  input.fill(0);
  assert.deepEqual(mod.commitProfileImport(result.preview.token), { ok: true });
  assert.equal(f.attempts(), 1);
  assert.deepEqual(JSON.parse(f.raw()), incoming);
  assert.equal(game.getState().coins, 42); assert.equal(game.getState().volume, 0); assert.equal(game.getState().haptic, false);
  assert.deepEqual(game.getState().ownedCues, ["ash", "brass"]);
  assert.equal(game.getState().stakeOn, false);
  assert.equal(game.getState().storageStatus, "ready");
  assert.deepEqual(mod.commitProfileImport(result.preview.token), { ok: false, reason: "no-preview" });
  assert.equal((await f.load()).useGame.getState().coins, 42);
});
test("cancel, invalid candidate, and legacy without opt-in never write", async t => {
  const f = fixture(t), mod = await f.load(), before = mod.useGame.getState();
  const p = mod.prepareProfileImport(file()); assert.ok(p.ok);
  assert.equal(mod.cancelProfileImport(p.preview.token), true);
  assert.deepEqual(mod.commitProfileImport(p.preview.token), { ok: false, reason: "no-preview" });
  assert.deepEqual(mod.prepareProfileImport(new Uint8Array([0xff])), { ok: false, reason: "invalid-profile", code: "encoding" });
  const legacy = new TextEncoder().encode(JSON.stringify(incoming));
  assert.deepEqual(mod.prepareProfileImport(legacy), { ok: false, reason: "invalid-profile", code: "legacy" });
  const l = mod.prepareProfileImport(legacy, true); assert.ok(l.ok); assert.equal(l.preview.source, "legacy-v1");
  assert.equal(f.attempts(), 0); assert.equal(mod.useGame.getState(), before); assert.deepEqual(JSON.parse(f.raw()), old);
});
test("only menu/attract may preview or commit, and stale in-memory profile is rejected", async t => {
  const f = fixture(t), mod = await f.load(), game = mod.useGame;
  game.getState().patch({ screen: "table", phase: "aim" });
  assert.deepEqual(mod.prepareProfileImport(file()), { ok: false, reason: "active-match" });
  game.getState().patch({ screen: "menu", phase: "attract" });
  const p = mod.prepareProfileImport(file()); assert.ok(p.ok);
  game.getState().patch({ screen: "table", phase: "aim" });
  assert.deepEqual(mod.commitProfileImport(p.preview.token), { ok: false, reason: "active-match" });
  assert.equal(f.attempts(), 0);
  game.getState().patch({ screen: "menu", phase: "attract" });
  const q = mod.prepareProfileImport(file()); assert.ok(q.ok);
  game.getState().grantCoins(5);
  assert.deepEqual(mod.commitProfileImport(q.preview.token), { ok: false, reason: "stale" });
  assert.equal(f.attempts(), 1); assert.equal(JSON.parse(f.raw()).coins, 782); assert.equal(game.getState().coins, 782);
});
test("observed external tab changes before preview or commit are never overwritten", async t => {
  const f = fixture(t), mod = await f.load(), game = mod.useGame;
  const external = JSON.stringify({ ...old, coins: 999 });
  const p = mod.prepareProfileImport(file()); assert.ok(p.ok);
  f.otherTab(external);
  assert.deepEqual(mod.commitProfileImport(p.preview.token), { ok: false, reason: "stale" });
  assert.deepEqual(mod.prepareProfileImport(file()), { ok: false, reason: "stale" });
  assert.equal(f.raw(), external); assert.equal(f.attempts(), 0); assert.equal(game.getState().coins, 777);
});
test("denied initial read never enables import overwrite later in same session", async t => {
  const f = fixture(t, true), mod = await f.load(), game = mod.useGame;
  assert.equal(game.getState().storageStatus, "session-only");
  f.denyRead(false);
  assert.deepEqual(mod.prepareProfileImport(file()), { ok: false, reason: "storage-unavailable" });
  assert.equal(f.attempts(), 0); assert.deepEqual(JSON.parse(f.raw()), old);
});
test("read denied after preview prevents write and preserves current state", async t => {
  const f = fixture(t), mod = await f.load(), before = mod.useGame.getState();
  const p = mod.prepareProfileImport(file()); assert.ok(p.ok);
  f.denyRead(true);
  assert.deepEqual(mod.commitProfileImport(p.preview.token), { ok: false, reason: "storage-unavailable" });
  assert.equal(f.attempts(), 0); assert.equal(mod.useGame.getState(), before); assert.deepEqual(JSON.parse(f.raw()), old);
});
for (const name of ["QuotaExceededError", "SecurityError"]) test("atomic setItem failure leaves both existing profile and current game untouched: " + name, async t => {
  const f = fixture(t), mod = await f.load(), before = mod.useGame.getState();
  const p = mod.prepareProfileImport(file()); assert.ok(p.ok);
  f.failWrites(name);
  assert.deepEqual(mod.commitProfileImport(p.preview.token), { ok: false, reason: "write-failed" });
  assert.equal(f.attempts(), 1); assert.equal(mod.useGame.getState(), before); assert.deepEqual(JSON.parse(f.raw()), old);
  f.failWrites(null);
  assert.deepEqual(mod.commitProfileImport(p.preview.token), { ok: false, reason: "no-preview" });
  const retry = mod.prepareProfileImport(file()); assert.ok(retry.ok);
  assert.deepEqual(mod.commitProfileImport(retry.preview.token), { ok: true }); assert.deepEqual(JSON.parse(f.raw()), incoming);
});
test("local export includes unsaved session progress and never attempts a storage write", async t => {
  const f = fixture(t, true), mod = await f.load(), game = mod.useGame;
  game.getState().grantCoins(12);
  const bytes = mod.exportProfileBytes();
  const exported = decodeProfile(bytes, { nowMs: Date.now() }).profile;
  assert.equal(exported.coins, 272);
  assert.equal(Object.keys(exported).length, 18);
  assert.equal("storageStatus" in exported, false);
  assert.equal(f.attempts(), 0);
  assert.deepEqual(JSON.parse(f.raw()), old);
});
test("export preserves valid inventory and maximum counters after a failed normal write", async t => {
  const f = fixture(t), mod = await f.load(), game = mod.useGame;
  assert.deepEqual(decodeProfile(mod.exportProfileBytes(), { nowMs: Date.now() }).profile, old);
  assert.equal(game.getState().buyCue("brass"), true);
  f.failWrites("QuotaExceededError");
  game.getState().grantCoins(Number.MAX_SAFE_INTEGER);
  assert.equal(game.getState().storageStatus, "write-failed");
  const attempts = f.attempts(), raw = f.raw();
  const exported = decodeProfile(mod.exportProfileBytes(), { nowMs: Date.now() }).profile;
  assert.equal(exported.coins, Number.MAX_SAFE_INTEGER);
  assert.equal(exported.cue, "brass"); assert.deepEqual(exported.ownedCues, ["ash", "brass"]);
  assert.equal(f.attempts(), attempts); assert.equal(f.raw(), raw);
});

test("two live stores: a stale tab's normal save cannot reverse another tab's confirmed imports", async t => {
  const f = fixture(t), a = await f.load(), b = await f.load();
  const bGame = b.useGame.getState();
  assert.equal(bGame.coins,777);
  const aFirst = a.prepareProfileImport(file()); assert.ok(aFirst.ok);
  assert.deepEqual(a.commitProfileImport(aFirst.preview.token), {ok:true});
  const firstRaw = f.raw(); assert.equal(f.attempts(),1);
  bGame.setVolume(.25);
  assert.equal(f.raw(),firstRaw,"stale tab overwrote the newly imported profile");
  assert.equal(f.attempts(),1);
  assert.equal(b.useGame.getState().storageStatus,"conflict");
  assert.deepEqual(decodeProfile(b.exportProfileBytes(),{nowMs:Date.now()}).profile,{...old,volume:.25});
  assert.deepEqual(b.prepareProfileImport(file()),{ok:false,reason:"stale"});
  const newer = {...incoming,coins:99};
  const aSecond = a.prepareProfileImport(encodeProfile(newer,Date.now())); assert.ok(aSecond.ok);
  assert.deepEqual(a.commitProfileImport(aSecond.preview.token),{ok:true});
  bGame.grantCoins(5);
  assert.equal(f.attempts(),2); assert.deepEqual(JSON.parse(f.raw()),newer);
  assert.equal(b.useGame.getState().coins,782); assert.equal(b.useGame.getState().storageStatus,"conflict");
  a.useGame.getState().setShake(false);
  assert.equal(f.attempts(),3); assert.deepEqual(JSON.parse(f.raw()),{...newer,shake:false});
});
test("observed external conflicts stay blocked even if the original bytes reappear, until reload", async t => {
  const f=fixture(t), first=f.raw(), b=await f.load();
  f.otherTab(JSON.stringify({...old,coins:13}));
  b.useGame.getState().setVolume(.2); assert.equal(f.attempts(),0);
  f.otherTab(first);
  b.useGame.getState().setShake(false);
  assert.equal(f.attempts(),0); assert.equal(f.raw(),first);
  assert.equal(b.useGame.getState().storageStatus,"conflict");
  assert.deepEqual(b.prepareProfileImport(file()),{ok:false,reason:"stale"});
  const fresh=await f.load();fresh.useGame.getState().setVolume(.3);
  assert.equal(f.attempts(),1);assert.deepEqual(JSON.parse(f.raw()),{...old,volume:.3});
});
test("normal save refuses writes on read failure and retries if the original bytes are unchanged", async t => {
  const f=fixture(t), mod=await f.load(), first=f.raw();
  f.denyRead(true); mod.useGame.getState().setVolume(.22);
  assert.equal(f.attempts(),0);assert.equal(f.raw(),first);
  assert.equal(mod.useGame.getState().storageStatus,"write-failed");
  assert.equal(decodeProfile(mod.exportProfileBytes(),{nowMs:Date.now()}).profile.volume,.22);
  f.denyRead(false);mod.useGame.getState().setCamera("eye");
  assert.equal(f.attempts(),1);assert.equal(mod.useGame.getState().storageStatus,"ready");
  assert.deepEqual(JSON.parse(f.raw()),{...old,volume:.22,camera:"eye"});
});
test("an externally deleted profile is never resurrected by a stale session", async t => {
  const f=fixture(t), b=await f.load();
  const preview=b.prepareProfileImport(file());assert.ok(preview.ok);
  f.otherTab(null);
  b.useGame.getState().setShake(false);
  assert.equal(f.attempts(),0);assert.equal(f.stored(),null);
  assert.equal(b.useGame.getState().storageStatus,"conflict");
  assert.deepEqual(b.commitProfileImport(preview.preview.token),{ok:false,reason:"stale"});
  assert.deepEqual(decodeProfile(b.exportProfileBytes(),{nowMs:Date.now()}).profile,{...old,shake:false});
  assert.equal(f.stored(),null);
});

test("graphics pause forbids preparing or committing a menu import, without writes", async t => {
  const f = fixture(t), mod = await f.load(), game = mod.useGame;
  const preview=mod.prepareProfileImport(file());assert.ok(preview.ok);
  game.getState().patch({ graphicsPaused: true });
  assert.deepEqual(mod.commitProfileImport(preview.preview.token), {ok:false,reason:"active-match"});
  assert.deepEqual(mod.prepareProfileImport(file()), {ok:false,reason:"active-match"});
  assert.equal(f.attempts(),0);assert.deepEqual(JSON.parse(f.raw()),old);
  assert.equal(game.getState().coins,old.coins);
  game.getState().patch({ graphicsPaused: false });
  assert.ok(mod.prepareProfileImport(file()).ok);assert.equal(f.attempts(),0);
});

test("ambiguous V1 JSON never starts a preview, invalidates the previous valid preview, and cannot write storage", async t => {
  const f=fixture(t), mod=await f.load();
  const before=mod.useGame.getState(), raw=f.raw();
  const validText=new TextDecoder().decode(file());
  const duplicate=validText.replace('"coins": 42','"coins": 42, "\\u0063oins": 999');
  assert.equal(JSON.parse(duplicate).profile.coins,999); // real grammar-valid last-wins baseline witness
  const p=mod.prepareProfileImport(file());assert.ok(p.ok);
  assert.deepEqual(mod.prepareProfileImport(new TextEncoder().encode(duplicate)),{ok:false,reason:"invalid-profile",code:"json"});
  assert.deepEqual(mod.commitProfileImport(p.preview.token),{ok:false,reason:"no-preview"});
  const legacy=JSON.stringify(incoming).replace('"coins":42','"coins":42,"coins":999');
  const bytes=new TextEncoder().encode(legacy);
  for(const approval of [false,true]) assert.deepEqual(mod.prepareProfileImport(bytes,approval),{ok:false,reason:"invalid-profile",code:"json"});
  assert.equal(mod.useGame.getState(),before);assert.equal(f.raw(),raw);assert.equal(f.attempts(),0);
  assert.deepEqual(decodeProfile(mod.exportProfileBytes(),{nowMs:Date.now()}).profile,old);
});
