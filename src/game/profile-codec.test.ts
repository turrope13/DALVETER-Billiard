import assert from "node:assert/strict";
import test from "node:test";
import { decodeProfile, encodeProfile, MAX_PROFILE_BYTES, ProfileCodecError, type ProfileV1 } from "./profile-codec.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const profile: ProfileV1 = {
  coins: 0, cue: "brass", felt: "midnight", ownedCues: ["ash", "brass"], ownedFelts: ["club", "midnight"],
  volume: 0, shake: false, haptic: false, camera: "eye", wins: 9, losses: 0, streak: 3, bestStreak: 6,
  lastDaily: "2026-12-23", lastChalk: NOW - 1234, difficulty: "sharp", callPocket: false, dailyBest: 0,
};
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const raw = (value: string) => new TextEncoder().encode(value);
const envelope = (p: unknown, extra: Record<string, unknown> = {}) => ({ format: "dalveter-billiard-profile", version: 1, profile: p, ...extra });
const decode = (value: unknown, legacy = false) => decodeProfile(bytes(value), { nowMs: NOW, allowLegacyV1: legacy });
const code = (expected: ProfileCodecError["code"]) => (e: unknown) => e instanceof ProfileCodecError && e.code === expected;

test("deterministic envelope roundtrip exports only the 18 persisted fields and preserves zero/false", () => {
  const fullState = { ...profile, storageStatus: "session-only", screen: "table", balls: [{ x: 1 }], secret: "synthetic-not-for-export" };
  const encoded = encodeProfile(fullState, NOW);
  assert.deepEqual(encoded, encodeProfile(profile, NOW));
  const parsed = JSON.parse(new TextDecoder().decode(encoded)) as { profile: ProfileV1 };
  assert.deepEqual(parsed, envelope(profile));
  assert.equal(Object.keys(parsed.profile).length, 18);
  const decoded = decodeProfile(encoded, { nowMs: NOW });
  assert.deepEqual(decoded, { profile, source: "envelope-v1" });
  decoded.profile.ownedCues.push("ivory");
  assert.deepEqual(profile.ownedCues, ["ash", "brass"]);
});
test("complete raw v1 is an explicit opt-in legacy migration only", () => {
  assert.throws(() => decode(profile), code("legacy"));
  const migrated = decode(profile, true);
  assert.deepEqual(migrated, { profile, source: "legacy-v1" });
  assert.deepEqual(decodeProfile(encodeProfile(migrated.profile, NOW), { nowMs: NOW }), { profile, source: "envelope-v1" });
  assert.throws(() => decode({ ...profile, extra: 1 }, true), code("schema"));
  const { coins, ...partial } = profile;
  assert.throws(() => decode(partial, true), code("schema"));
});
test("wrong envelope format or unknown version is never treated as legacy", () => {
  assert.throws(() => decode(envelope(profile, { format: "other" }), true), code("format"));
  for (const version of [0, 2, "1", null]) assert.throws(() => decode(envelope(profile, { version }), true), code("version"));
  assert.throws(() => decode({ format: "dalveter-billiard-profile", profile }, true), code("schema"));
});
test("byte limit precedes decoding; exactly 16 KiB valid UTF-8 is accepted", () => {
  const json = JSON.stringify(envelope(profile));
  const padded = raw(json + " ".repeat(MAX_PROFILE_BYTES - raw(json).byteLength));
  assert.equal(padded.byteLength, MAX_PROFILE_BYTES);
  assert.deepEqual(decodeProfile(padded, { nowMs: NOW }).profile, profile);
  assert.throws(() => decodeProfile(new Uint8Array(MAX_PROFILE_BYTES + 1).fill(255), { nowMs: NOW }), code("size"));
  assert.throws(() => decodeProfile(new Uint8Array(), { nowMs: NOW }), code("size"));
});
test("invalid UTF-8 and malformed JSON fail closed; optional UTF-8 BOM accepted", () => {
  assert.throws(() => decodeProfile(Uint8Array.from([0xc3, 0x28]), { nowMs: NOW }), code("encoding"));
  for (const text of ["{", '{"a":}', "garbage"]) assert.throws(() => decodeProfile(raw(text), { nowMs: NOW }), code("json"));
  for (const val of [null, [], false, 1, "text"]) assert.throws(() => decode(val), code("schema"));
  const body = encodeProfile(profile, NOW);
  const bom = new Uint8Array(body.length + 3);
  bom.set([0xef, 0xbb, 0xbf]); bom.set(body, 3);
  assert.deepEqual(decodeProfile(bom, { nowMs: NOW }).profile, profile);
});
test("unknown outer or profile fields and prototype-like keys rejected; no partial salvage", () => {
  for (const field of ["storageStatus", "foulNotice", "__proto__", "constructor", "prototype", "session", "token"]) {
    assert.throws(() => decode(envelope({ ...profile, [field]: "synthetic" })), code("schema"));
    assert.throws(() => decode(envelope(profile, { [field]: "synthetic" })), code("schema"));
  }
  assert.equal(({} as Record<string, unknown>).synthetic, undefined);
  const { wins, ...partial } = profile;
  assert.throws(() => decode(envelope(partial)), code("schema"));
});
test("strict counter and settings values: no coercion, nulls, invalid enums or nonfinite numbers", () => {
  for (const v of ["260", -1, 0.1, null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => decode(envelope({ ...profile, coins: v })), code("value"));
  }
  const infinite = JSON.stringify(envelope(profile)).replace('"coins":0', '"coins":1e309');
  assert.throws(() => decodeProfile(raw(infinite), { nowMs: NOW }), code("value"));
  for (const p of [{ volume: 1.01 }, { volume: "0" }, { shake: "false" }, { haptic: 0 }, { camera: "top" }, { difficulty: "expert" }, { callPocket: null }, { dailyBest: -1 }, { wins: "3" }]) {
    assert.throws(() => decode(envelope({ ...profile, ...p })), code("value"));
  }
  assert.equal(decode(envelope({ ...profile, coins: Number.MAX_SAFE_INTEGER, volume: 1 })).profile.coins, Number.MAX_SAFE_INTEGER);
});
test("inventory must contain unique known IDs, base item and equipped membership", () => {
  for (const ownedCues of [[], ["brass"], ["ash", "ash", "brass"], ["ash", "brass", "unknown"], ["ash", "brass", null], ["ash", "brass", "ebony", "ivory", "ivory"]]) {
    assert.throws(() => decode(envelope({ ...profile, ownedCues })), code("value"));
  }
  assert.throws(() => decode(envelope({ ...profile, cue: "ivory" })), code("value"));
  assert.throws(() => decode(envelope({ ...profile, ownedFelts: ["club"] })), code("value"));
  assert.throws(() => decode(envelope({ ...profile, ownedFelts: { club: true } })), code("value"));
});
test("real calendar dates only; clock skew allowed only within a bounded minute", () => {
  for (const lastDaily of ["2026-02-31", "2025-02-29", "2026-13-01", "2026-1-01", "2026-12-23T00:00:00Z"]) {
    assert.throws(() => decode(envelope({ ...profile, lastDaily })), code("value"));
  }
  assert.equal(decode(envelope({ ...profile, lastDaily: "2024-02-29", lastChalk: NOW + 60_000 })).profile.lastDaily, "2024-02-29");
  assert.equal(decode(envelope({ ...profile, lastDaily: "", lastChalk: 0 })).profile.lastDaily, "");
  for (const lastChalk of [-1, "1", NOW + 60_001, Number.MAX_SAFE_INTEGER]) assert.throws(() => decode(envelope({ ...profile, lastChalk })), code("value"));
});
test("export rejects invalid persisted fields and reference time; output errors contain no input values", () => {
  assert.throws(() => encodeProfile({ ...profile, coins: -1 }, NOW), code("value"));
  assert.throws(() => encodeProfile(profile, NaN), code("reference-time"));
  assert.throws(() => decodeProfile(bytes(envelope(profile)), { nowMs: -1 }), code("reference-time"));
  const sentinel = "synthetic-sensitive-input";
  assert.throws(() => decode(envelope({ ...profile, unknown: sentinel })), (e: unknown) => e instanceof ProfileCodecError && !e.message.includes(sentinel));
});
