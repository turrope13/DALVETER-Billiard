import { BALL_R, TABLE_L, TABLE_W, type Ball, canPlace, findCuePlacement } from "./physics.ts";
import type { Group } from "./rules.ts";

export type PlannedShot = {
  angle: number;
  power: number;
  place: { x: number; z: number } | null;
};

const POCKETS = [
  { x: -TABLE_L / 2 + 0.03, z: -TABLE_W / 2 + 0.03 },
  { x: TABLE_L / 2 - 0.03, z: -TABLE_W / 2 + 0.03 },
  { x: -TABLE_L / 2 + 0.03, z: TABLE_W / 2 - 0.03 },
  { x: TABLE_L / 2 - 0.03, z: TABLE_W / 2 - 0.03 },
  { x: 0, z: -TABLE_W / 2 + 0.012 },
  { x: 0, z: TABLE_W / 2 - 0.012 },
];

function blocked(
  balls: Ball[],
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  ignore: number[],
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  for (const b of balls) {
    if (b.potted || ignore.includes(b.id)) continue;
    const fx = b.x - x1;
    const fz = b.z - z1;
    const t = fx * ux + fz * uz;
    if (t < BALL_R || t > len - BALL_R * 0.25) continue;
    const px = x1 + ux * t;
    const pz = z1 + uz * t;
    const ox = b.x - px;
    const oz = b.z - pz;
    if (ox * ox + oz * oz < (BALL_R * 2 - 0.004) ** 2) return true;
  }
  return false;
}

function inside(x: number, z: number): boolean {
  return Math.abs(x) < TABLE_L / 2 - BALL_R - 0.01 && Math.abs(z) < TABLE_W / 2 - BALL_R - 0.01;
}

// Pocket IDs use the same order as CALL_POCKETS. Preserve the pre-shot intent
// alongside the plan, regardless of how the shot is later shaped or plays out.
export type ShotChoice = { kind: "direct" | "fallback"; plan: PlannedShot; calledPocket: number };

export function chooseShotDetailed(
  balls: Ball[],
  group: Group | null,
  open: boolean,
  ballInHand: boolean,
  kitchenOnly: boolean,
  onlyId?: number,
): ShotChoice | null {
  const cue = balls.find((b) => b.id === 0)!;
  const own = balls.filter((b) => {
    if (b.potted || b.id === 0) return false;
    if (onlyId) return b.id === onlyId;
    if (open || !group) return b.id !== 8;
    const left = balls.some((o) => !o.potted && (group === "solids" ? o.id >= 1 && o.id <= 7 : o.id >= 9));
    if (!left) return b.id === 8;
    return group === "solids" ? b.id >= 1 && b.id <= 7 : b.id >= 9;
  });

  const places: { x: number; z: number }[] = ballInHand
    ? candidatePlaces(balls, kitchenOnly)
    : [{ x: cue.x, z: cue.z }];

  if (!places.length) return null;

  let best = -1e9;
  let calledPocket = 0;
  let pick: PlannedShot = { angle: 0, power: 0.45, place: null };

  for (const place of places) {
    for (const obj of own) {
      if (onlyId != null && obj.id !== onlyId) continue;
      for (const [pocketId, pocket] of POCKETS.entries()) {
        const pdx = pocket.x - obj.x;
        const pdz = pocket.z - obj.z;
        const plen = Math.hypot(pdx, pdz);
        if (plen < 0.08) continue;
        const dirx = pdx / plen;
        const dirz = pdz / plen;
        const gx = obj.x - dirx * BALL_R * 2;
        const gz = obj.z - dirz * BALL_R * 2;
        if (!inside(gx, gz)) continue;
        if (blocked(balls, obj.x, obj.z, pocket.x, pocket.z, [obj.id, 0])) continue;
        if (blocked(balls, place.x, place.z, gx, gz, [0, obj.id])) continue;
        const adx = gx - place.x;
        const adz = gz - place.z;
        const alen = Math.hypot(adx, adz);
        if (alen < 0.05) continue;
        const ax = adx / alen;
        const az = adz / alen;
        const cut = ax * dirx + az * dirz;
        if (cut < 0.22) continue;
        const score = cut * 3.2 - alen * 0.35 - plen * 0.25 + (ballInHand ? 0.15 : 0);
        if (score > best) {
          best = score;
          calledPocket = pocketId;
          const err = (1 - cut) * 0.03 * (Math.random() - 0.5) * 2;
          let power = Math.max(0.22, Math.min(0.82, 0.22 + alen * 0.22 + plen * 0.08));
          if (cut < 0.35) power *= 0.9;
          pick = {
            angle: Math.atan2(az, ax) + err,
            power,
            place: ballInHand ? place : null,
          };
        }
      }
    }
  }

  if (best < -100) {
    const target =
      onlyId != null
        ? balls.find((b) => !b.potted && b.id === onlyId)
        : (own[0] ?? balls.find((b) => !b.potted && b.id !== 0));
    if (!target) return null;
    const place = places[0]!;
    // A fallback still declares an intended pocket before striking; nearest
    // target pocket is a deterministic default when no direct pot was found.
    const nearest = POCKETS.reduce((a, p, id) =>
      Math.hypot(p.x - target.x, p.z - target.z) <
      Math.hypot(POCKETS[a]!.x - target.x, POCKETS[a]!.z - target.z) ? id : a, 0);
    return { kind: "fallback", calledPocket: nearest, plan: {
      angle: Math.atan2(target.z - place.z, target.x - place.x) + (Math.random() - 0.5) * 0.08,
      power: 0.38,
      place: ballInHand ? place : null,
    } };
  }
  return { kind: "direct", plan: pick, calledPocket };
}

/** Retain the original unshaped plan API for human hints and existing callers. */
export function chooseShot(
  balls: Ball[], group: Group | null, open: boolean,
  ballInHand: boolean, kitchenOnly: boolean, onlyId?: number,
): PlannedShot | null {
  return chooseShotDetailed(balls, group, open, ballInHand, kitchenOnly, onlyId)?.plan ?? null;
}

function candidatePlaces(balls: Ball[], kitchenOnly: boolean): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const x0 = kitchenOnly ? -TABLE_L / 2 + 0.12 : -TABLE_L / 2 + 0.16;
  const x1 = kitchenOnly ? -TABLE_L / 4 - 0.02 : TABLE_L / 2 - 0.16;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 4; j++) {
      const x = x0 + ((x1 - x0) * i) / 4;
      const z = -TABLE_W / 3 + (j * TABLE_W) / 5;
      if (canPlace(balls, x, z, kitchenOnly)) out.push({ x, z });
    }
  }
  if (!out.length) {
    const fallback = findCuePlacement(balls, kitchenOnly, { x: -TABLE_L / 4 - 0.05, z: 0.04 });
    if (fallback) out.push(fallback);
  }
  return out;
}
