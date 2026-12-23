import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("game UI source uses virtual points instead of real-currency labels", () => {
  for (const relative of ["../components/club-ui.tsx", "../components/table-tools.tsx", "./hint.ts"]) {
    const source = readFileSync(new URL(relative, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\$(?!\{)|[€£¥₽]|доллар|рубл/iu, relative);
  }
});
