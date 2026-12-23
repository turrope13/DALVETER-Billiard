import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { foulTitle, pocketName } from "./names.ts";

describe("pocketName", () => {
  it("names pocket 5", () => {
    assert.equal(pocketName(5), "6 борт справа");
  });
});

describe("foulTitle", () => {
  it("keeps a scratch message", () => {
    assert.equal(foulTitle("Биток в лузе"), "Биток в лузе");
  });

  it('returns "" for "Можно бить ещё"', () => {
    assert.equal(foulTitle("Можно бить ещё"), "");
  });
});
