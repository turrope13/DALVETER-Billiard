import { TABLE_L, TABLE_W } from "./physics";

export const CALL_POCKETS: readonly { id: 0 | 1 | 2 | 3 | 4 | 5; x: number; z: number }[] = [
  { id: 0, x: -TABLE_L / 2 - 0.012, z: -TABLE_W / 2 - 0.012 },
  { id: 1, x: TABLE_L / 2 + 0.012, z: -TABLE_W / 2 - 0.012 },
  { id: 2, x: -TABLE_L / 2 - 0.012, z: TABLE_W / 2 + 0.012 },
  { id: 3, x: TABLE_L / 2 + 0.012, z: TABLE_W / 2 + 0.012 },
  { id: 4, x: 0, z: -TABLE_W / 2 - 0.02 },
  { id: 5, x: 0, z: TABLE_W / 2 + 0.02 },
];

/** Index of the nearest pocket if within 0.2, otherwise -1. */
export function pocketAt(x: number, z: number): number {
  let best = -1;
  let bestD = 0.2;
  for (const p of CALL_POCKETS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestD) {
      bestD = d;
      best = p.id;
    }
  }
  return best;
}

/** True when no pocket was called, or the ball is in the called pocket. */
export function calledOk(called: number | null, x: number, z: number): boolean {
  return called === null || pocketAt(x, z) === called;
}
