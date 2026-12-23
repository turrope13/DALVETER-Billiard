import {
  BALL_R,
  HEAD_STRING,
  TABLE_L,
  TABLE_W,
  canPlace,
  createBall,
  type Ball,
} from "./physics.ts";

/** xmur3 string hash → mulberry32. Same date always yields the same stream. */
function mulberry32(seedKey: string): () => number {
  let h = 1779033703 ^ seedKey.length;
  for (let i = 0; i < seedKey.length; i++) {
    h = Math.imul(h ^ seedKey.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  let a = (h ^ (h >>> 16)) | 0;

  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUE_X = HEAD_STRING - 0.02;
const CUE_Z = 0;

/** Object field starts just past the kitchen so it cannot sit on the cue. */
const X_MIN = HEAD_STRING + BALL_R * 4;
const X_MAX = TABLE_L / 2 - BALL_R - 0.05;
const Z_LIM = TABLE_W / 2 - BALL_R - 0.02;

const CORNER_MOUTH = 0.07 + BALL_R + 0.012;
const SIDE_MOUTH = 0.06 + BALL_R + 0.016;
const POCKETS: readonly (readonly [number, number, number])[] = [
  [TABLE_L / 2 + 0.012, TABLE_W / 2 + 0.012, CORNER_MOUTH],
  [TABLE_L / 2 + 0.012, -(TABLE_W / 2 + 0.012), CORNER_MOUTH],
  [-(TABLE_L / 2 + 0.012), TABLE_W / 2 + 0.012, CORNER_MOUTH],
  [-(TABLE_L / 2 + 0.012), -(TABLE_W / 2 + 0.012), CORNER_MOUTH],
  [0, TABLE_W / 2 + 0.02, SIDE_MOUTH],
  [0, -(TABLE_W / 2 + 0.02), SIDE_MOUTH],
];

/** True when any part of the ball would sit in a corner or side pocket mouth. */
function inPocketMouth(x: number, z: number): boolean {
  for (const [px, pz, reach] of POCKETS) {
    const dx = x - px;
    const dz = z - pz;
    if (dx * dx + dz * dz < reach * reach) return true;
  }
  const ax = Math.abs(x);
  const az = Math.abs(z);
  if (ax > TABLE_L / 2 - 0.1 - BALL_R && az > TABLE_W / 2 - 0.1 - BALL_R) return true;
  if (ax < 0.078 + BALL_R && az > TABLE_W / 2 - BALL_R - 0.004 - BALL_R) return true;
  return false;
}

function overlaps(balls: Ball[], x: number, z: number): boolean {
  const min = BALL_R * 2 + 0.002;
  for (const b of balls) {
    if (b.potted) continue;
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < min * min) return true;
  }
  return false;
}

function trySpot(balls: Ball[], x: number, z: number): boolean {
  if (x < X_MIN || x > X_MAX || Math.abs(z) > Z_LIM + 1e-9) return false;
  if (inPocketMouth(x, z)) return false;
  if (overlaps(balls, x, z)) return false;
  return canPlace(balls, x, z, false);
}

function placeObject(balls: Ball[], id: number, rand: () => number): Ball {
  for (let n = 0; n < 80; n++) {
    const x = X_MIN + rand() * (X_MAX - X_MIN);
    const z = (rand() * 2 - 1) * Z_LIM;
    if (trySpot(balls, x, z)) return createBall(id, x, z);
  }

  const cols = 20;
  const rows = 12;
  for (let i = 0; i <= cols; i++) {
    for (let j = 0; j <= rows; j++) {
      const x = X_MIN + (i / cols) * (X_MAX - X_MIN);
      const z = -Z_LIM + (j / rows) * (Z_LIM * 2);
      if (trySpot(balls, x, z)) return createBall(id, x, z);
    }
  }

  for (let i = 0; i < 24; i++) {
    const x = X_MIN + i * BALL_R * 2.6;
    if (trySpot(balls, x, 0)) return createBall(id, x, 0);
  }

  return createBall(id, X_MIN + (id - 1) * BALL_R * 2.6, 0);
}

export function dailyBalls(date: string): Ball[] {
  const rand = mulberry32(date);
  const balls: Ball[] = [createBall(0, CUE_X, CUE_Z)];
  for (let id = 1; id <= 6; id++) balls.push(placeObject(balls, id, rand));
  return balls;
}

export function dailyGoal(balls: Ball[]): boolean {
  for (let id = 1; id <= 6; id++) {
    const ball = balls.find((b) => b.id === id);
    if (!ball?.potted) return false;
  }
  return true;
}

export const DAILY_HINT = "Забейте шесть шаров. Считаются удары.";
