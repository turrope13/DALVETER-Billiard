import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { BALL_R, HEAD_STRING, TABLE_L, TABLE_W } from "./physics.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./physics") return nextResolve("./physics.ts", context);
    return nextResolve(specifier, context);
  },
});

const { inKitchen, kitchenRect } = await import("./kitchen.ts");

test("kitchenRect spans the head rail to the head string", () => {
  const rect = kitchenRect();
  const x0 = -TABLE_L / 2 + BALL_R;
  const x1 = HEAD_STRING;
  assert.equal(rect.z, 0);
  assert.equal(rect.x, (x0 + x1) / 2);
  assert.equal(rect.w, x1 - x0);
  assert.equal(rect.d, TABLE_W - 2 * BALL_R);
});

test("inKitchen is behind the head string and inside the inset rails", () => {
  const head = -TABLE_L / 2 + BALL_R;
  const side = TABLE_W / 2 - BALL_R;
  assert.equal(inKitchen(HEAD_STRING, 0), true);
  assert.equal(inKitchen(HEAD_STRING + 0.002, 0), true);
  assert.equal(inKitchen(HEAD_STRING + 0.002 + 1e-9, 0), false);
  assert.equal(inKitchen(head, 0), true);
  assert.equal(inKitchen(head - 1e-9, 0), false);
  assert.equal(inKitchen(HEAD_STRING, side), true);
  assert.equal(inKitchen(HEAD_STRING, -side), true);
  assert.equal(inKitchen(HEAD_STRING, side + 1e-9), false);
  assert.equal(inKitchen(0, 0), false);
  assert.equal(inKitchen(HEAD_STRING - 0.05, TABLE_W), false);
});
