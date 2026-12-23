import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HINT_COST, buyHint, hintLine } from "./hint.ts";

describe("buyHint", () => {
  it("spends HINT_COST when coins are enough", () => {
    const result = buyHint(HINT_COST);
    assert.equal(result.ok, true);
    assert.equal(result.coins, 0);

    const extra = buyHint(50);
    assert.equal(extra.ok, true);
    assert.equal(extra.coins, 50 - HINT_COST);
  });

  it("leaves coins unchanged when there are not enough", () => {
    const result = buyHint(HINT_COST - 1);
    assert.equal(result.ok, false);
    assert.equal(result.coins, HINT_COST - 1);

    const empty = buyHint(0);
    assert.equal(empty.ok, false);
    assert.equal(empty.coins, 0);
  });
});

describe("hintLine", () => {
  it("returns the shown line when ok", () => {
    assert.equal(hintLine(true), "Подсказка показана");
  });

  it("returns the cost line when not ok", () => {
    assert.equal(hintLine(false), "Нужно 20 очков");
  });
});
