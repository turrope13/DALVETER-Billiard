import { BALL_R, FOOT_X, TABLE_L, TABLE_W, spotObjectBall, type Ball } from "./physics";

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

/** Club-only credited pot filter, shared by live table and guard simulation.
 * The caller enables it; the uncalled/mismatched object is physically respotted.
 * A scratch is retained for judging. Preserve input pot order. */
export function creditClubPots(balls: Ball[], potted: readonly number[], called: number | null): number[] {
  return potted.filter(id => {
    if (id === 0) return true;
    const ball = balls.find(b => b.id === id);
    if (!ball) return false;
    if (called !== null && calledOk(called, ball.x, ball.z)) return true;
    const preferred = Array.from({ length: 10 }, (_, i) => ({
      x: FOOT_X - i * BALL_R * 2.2, z: i % 2 === 0 ? 0 : .07,
    }));
    preferred.push({ x: FOOT_X, z: .16 });
    spotObjectBall(balls, id, 10, BALL_R * 2.2, preferred);
    return false;
  });
}
