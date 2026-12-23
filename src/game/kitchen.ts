import { HEAD_STRING, TABLE_L, TABLE_W, BALL_R } from "./physics";

/** Cue-center box on legal cloth from the head rail to the head string. */
export function kitchenRect(): { x: number; z: number; w: number; d: number } {
  const x0 = -TABLE_L / 2 + BALL_R;
  const x1 = HEAD_STRING;
  return {
    x: (x0 + x1) / 2,
    z: 0,
    w: x1 - x0,
    d: TABLE_W - 2 * BALL_R,
  };
}

/** True when the point is behind the head string and inside the rails inset by BALL_R. */
export function inKitchen(x: number, z: number): boolean {
  const xRail = TABLE_L / 2 - BALL_R;
  const zRail = TABLE_W / 2 - BALL_R;
  return x <= HEAD_STRING + 0.002 && Math.abs(x) <= xRail && Math.abs(z) <= zRail;
}
