import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  handoff,
  otherSeat,
  seatGroupNote,
  seatLabel,
  type Seat,
} from "./hotseat.ts";

describe("otherSeat", () => {
  it("swaps 0 and 1", () => {
    assert.equal(otherSeat(0), 1);
    assert.equal(otherSeat(1), 0);
  });
});

describe("seatLabel", () => {
  it("labels seats as players", () => {
    assert.equal(seatLabel(0), "Игрок 1");
    assert.equal(seatLabel(1), "Игрок 2");
  });
});

describe("handoff", () => {
  it("contains the right player", () => {
    const seats: Seat[] = [0, 1];
    for (const s of seats) {
      const text = handoff(s);
      assert.match(text, /^Ход: /);
      assert.ok(text.includes(seatLabel(s)));
      assert.equal(text, "Ход: " + seatLabel(s));
    }
  });
});

describe("seatGroupNote", () => {
  it("notes open table, solids, and stripes", () => {
    assert.equal(seatGroupNote(null, 0), "Игрок 1 · стол открыт");
    assert.equal(seatGroupNote("solids", 1), "Игрок 2 · сплошные");
    assert.equal(seatGroupNote("stripes", 0), "Игрок 1 · полосатые");
  });
});
