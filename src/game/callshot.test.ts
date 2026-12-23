import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./physics") return nextResolve("./physics.ts", context);
    return nextResolve(specifier, context);
  },
});

const { CALL_POCKETS, calledOk, pocketAt } = await import("./callshot.ts");

const pocket5 = CALL_POCKETS[5]!;

test("pocketAt near pocket 5 returns 5", () => {
  assert.equal(pocketAt(pocket5.x, pocket5.z), 5);
  assert.equal(pocketAt(pocket5.x + 0.04, pocket5.z - 0.03), 5);
});

test("calledOk(null, anything) is true", () => {
  assert.equal(calledOk(null, 0, 0), true);
  assert.equal(calledOk(null, 12.5, -8), true);
});

test("calledOk(5, pocket5) is true", () => {
  assert.equal(calledOk(5, pocket5.x, pocket5.z), true);
});

test("calledOk(1, pocket5) is false", () => {
  assert.equal(calledOk(1, pocket5.x, pocket5.z), false);
});
