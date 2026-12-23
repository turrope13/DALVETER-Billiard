export type Seat = 0 | 1;

export function otherSeat(s: Seat): Seat {
  return s === 0 ? 1 : 0;
}

export function seatLabel(s: Seat): string {
  return s === 0 ? "Игрок 1" : "Игрок 2";
}

export function handoff(s: Seat): string {
  return "Ход: " + seatLabel(s);
}

export function seatGroupNote(
  group: "solids" | "stripes" | null,
  seat: Seat,
): string {
  if (group === null) return seatLabel(seat) + " · стол открыт";
  if (group === "solids") return seatLabel(seat) + " · сплошные";
  return seatLabel(seat) + " · полосатые";
}
