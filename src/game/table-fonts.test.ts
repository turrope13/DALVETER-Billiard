import test from "node:test";
import assert from "node:assert/strict";
import { chooseTableFonts, FALLBACK_TABLE_FONTS, LOCAL_TABLE_FONTS } from "./table-fonts.ts";

test("table chooses local faces only after both specified weights load", async () => {
  const calls: [string, string][] = [];
  const fonts = { load: async (spec: string, text: string) => {
    calls.push([spec, text]);
    return [{}];
  }};
  assert.equal(await chooseTableFonts(fonts), LOCAL_TABLE_FONTS);
  assert.deepEqual(calls, [
    ['600 54px "Cormorant Garamond"', "DALVETER"],
    ["700 52px Manrope", "0123456789"],
  ]);
});

test("table uses a stable all-fallback pair on absent browser FontFaceSet", async () => {
  assert.equal(await chooseTableFonts(undefined), FALLBACK_TABLE_FONTS);
});

test("table uses the stable all-fallback pair if a font face is not found", async () => {
  assert.equal(await chooseTableFonts({ load: async (spec) => spec.includes("Manrope") ? [] : [{}] }), FALLBACK_TABLE_FONTS);
});

test("table remains playable if a local font load rejects or throws", async () => {
  assert.equal(await chooseTableFonts({ load: async () => { throw new Error("failed"); } }), FALLBACK_TABLE_FONTS);
  assert.equal(await chooseTableFonts({ load: () => { throw new Error("failed synchronously"); } }), FALLBACK_TABLE_FONTS);
});

test("table uses fallback after deadline, even when a late font subsequently loads or rejects", async () => {
  let complete!: (faces: readonly unknown[]) => void;
  let reject!: (reason: unknown) => void;
  const lateOne = new Promise<readonly unknown[]>(resolve => { complete=resolve; });
  const lateTwo = new Promise<readonly unknown[]>((_, fail)=>{ reject=fail; });
  const result = await chooseTableFonts({ load: spec => spec.includes("Manrope")?lateOne:lateTwo }, 5);
  assert.equal(result, FALLBACK_TABLE_FONTS);
  complete([{}]);
  reject(new Error("late failure"));
  await Promise.resolve();
  assert.equal(result, FALLBACK_TABLE_FONTS);
});

test("mixed asynchronous rejection and synchronous throw do not orphan a rejection", async () => {
  const fonts = { load: (spec: string) => {
    if (spec.includes("Manrope")) throw new Error("sync fail");
    return Promise.reject(new Error("async fail"));
  }};
  assert.equal(await chooseTableFonts(fonts), FALLBACK_TABLE_FONTS);
  await new Promise(resolve => setImmediate(resolve));
});
