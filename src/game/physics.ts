/** 2D billiard simulation on the felt plane (x, z). Y is visual only. */

export const BALL_R = 0.028575;
export const TABLE_L = 2.24;
export const TABLE_W = 1.12;
/** Kitchen is x <= HEAD_STRING (head rail is -X). */
export const HEAD_STRING = -TABLE_L / 4;
export const FOOT_X = TABLE_L / 4;

const MIN_SPEED = 0.016;
const SLEEP_SPEED = 0.028;
const BALL_E = 0.93;
/** Below this normal speed a cushion absorbs instead of springing the ball back. */
const CUSHION_DEAD = 0.11;

export type Ball = {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Side english −1..1, cue only. */
  spin: number;
  /** Follow / draw −1..1, cue only. */
  follow: number;
  potted: boolean;
};

export type ShotTrack = {
  firstHit: number | null;
  railAfter: boolean;
  potted: number[];
  cuePotted: boolean;
  /** Peak impact speed, for juice. */
  hit: number;
  cushion: number;
};

export function makeTrack(): ShotTrack {
  return { firstHit: null, railAfter: false, potted: [], cuePotted: false, hit: 0, cushion: 0 };
}

export function createBall(id: number, x: number, z: number): Ball {
  return { id, x, z, vx: 0, vz: 0, spin: 0, follow: 0, potted: false };
}

export function rackBalls(): Ball[] {
  const balls: Ball[] = [];
  balls.push(createBall(0, HEAD_STRING, 0));

  const slots: number[] = new Array(15).fill(0);
  slots[4] = 8;
  slots[10] = 1;
  slots[14] = 9;
  const rest = [2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15];
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = rest[i]!;
    rest[i] = rest[j]!;
    rest[j] = t;
  }
  let r = 0;
  for (let i = 0; i < slots.length; i++) {
    if (slots[i] === 0) slots[i] = rest[r++]!;
  }

  const gap = BALL_R * 2 + 0.00035;
  const rowGap = gap * Math.sin(Math.PI / 3);
  let k = 0;
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      const x = FOOT_X + row * rowGap;
      const z = (i - row / 2) * gap;
      balls.push(createBall(slots[k]!, x, z));
      k++;
    }
  }
  return balls;
}

export function solidsLeft(balls: Ball[]): number {
  return balls.filter((b) => !b.potted && b.id >= 1 && b.id <= 7).length;
}
export function stripesLeft(balls: Ball[]): number {
  return balls.filter((b) => !b.potted && b.id >= 9).length;
}

function pot(b: Ball, shot: ShotTrack) {
  if (b.potted) return;
  b.potted = true;
  b.vx = 0;
  b.vz = 0;
  b.spin = 0;
  shot.potted.push(b.id);
  if (b.id === 0) shot.cuePotted = true;
}

const SIDE_CAPTURE_HALF_WIDTH = 0.064;
// A finite back to the side opening; regular 1/240 s shots reach its front
// first. A teleported/overshot endpoint behind the mouth is not a score.
const SIDE_MOUTH_BACK_Z = TABLE_W / 2 + SIDE_CAPTURE_HALF_WIDTH;
const CORNER_CENTER_X = TABLE_L / 2 - 0.018;
const CORNER_CENTER_Z = TABLE_W / 2 - 0.018;
const CORNER_CAPTURE_RADIUS = 0.066;

/** An opening is not a pot: leave a corner rail open only if the moving
 * center is traveling toward the capture circle. The actual endpoint still
 * has to be in the circle for tryPocket to credit the shot. */
function approachesCorner(b: Ball): boolean {
  const ax = Math.abs(b.x), az = Math.abs(b.z);
  if (ax <= TABLE_L / 2 - 0.1 || az <= TABLE_W / 2 - 0.1 ||
      ax > CORNER_CENTER_X + CORNER_CAPTURE_RADIUS || az > CORNER_CENTER_Z + CORNER_CAPTURE_RADIUS) return false;
  const outgoing = (ax > TABLE_L / 2 - BALL_R && Math.sign(b.x) * b.vx > 0) ||
    (az > TABLE_W / 2 - BALL_R && Math.sign(b.z) * b.vz > 0);
  if (!outgoing) return false;
  const dx = Math.sign(b.x) * CORNER_CENTER_X - b.x;
  const dz = Math.sign(b.z) * CORNER_CENTER_Z - b.z;
  const forward = dx * b.vx + dz * b.vz;
  if (forward <= 0) return false;
  const cross = dx * b.vz - dz * b.vx;
  return cross * cross < CORNER_CAPTURE_RADIUS ** 2 * (b.vx * b.vx + b.vz * b.vz);
}

function tryPocket(b: Ball, shot: ShotTrack): boolean {
  const ax = Math.abs(b.x);
  const az = Math.abs(b.z);
  const xRail = TABLE_L / 2 - BALL_R;
  const zRail = TABLE_W / 2 - BALL_R;

  const inCorner =
    ax > TABLE_L / 2 - 0.1 &&
    az > TABLE_W / 2 - 0.1 &&
    (ax > xRail - 0.004 || az > zRail - 0.004);
  if (inCorner) {
    const cx = Math.sign(b.x) * CORNER_CENTER_X;
    const cz = Math.sign(b.z) * CORNER_CENTER_Z;
    const dx = b.x - cx;
    const dz = b.z - cz;
    if (dx * dx + dz * dz < CORNER_CAPTURE_RADIUS ** 2) {
      pot(b, shot);
      return true;
    }
  }

  const inSide = ax < SIDE_CAPTURE_HALF_WIDTH && az > TABLE_W / 2 - BALL_R * 0.28 && az <= SIDE_MOUTH_BACK_Z;
  if (inSide) {
    pot(b, shot);
    return true;
  }
  return false;
}

function inJaw(x: number, z: number): boolean {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  if (ax > TABLE_L / 2 - 0.1 && az > TABLE_W / 2 - 0.1) return true;
  if (ax < 0.078 && az > TABLE_W / 2 - BALL_R - 0.004) return true;
  return false;
}

function bounceCushion(b: Ball, shot: ShotTrack, axis: "x" | "z") {
  const normalSign = axis === "x" ? Math.sign(b.vx || 1) : Math.sign(b.vz || 1);
  const vn = axis === "x" ? Math.abs(b.vx) : Math.abs(b.vz);
  let vt = axis === "x" ? b.vz : b.vx;
  const incoming = Math.hypot(vn, vt);
  const follow = b.id === 0 ? b.follow : 0;

  let vnOut = 0;
  let vtOut = vt;
  if (vn >= CUSHION_DEAD) {
    const pace = Math.min(1, vn / 3.2);
    let e = Math.min(0.78, 0.58 + 0.16 * pace);
    e = Math.min(0.9, Math.max(0.45, e * (1 + follow * 0.12)));
    vnOut = vn * e;
    vtOut = vt * e;
    if (b.id === 0 && b.spin) {
      // Signed vertical spin reverses the tangential kick on opposite walls.
      const kick = b.spin * vnOut * 0.4 * normalSign;
      vtOut += axis === "x" ? kick : -kick;
    }
    if (follow) vtOut *= Math.max(0.5, 1 + follow * 0.14);
    const out = Math.hypot(vnOut, vtOut);
    const limit = incoming * 1.06;
    if (out > limit && out > 1e-8) {
      const scale = limit / out;
      vnOut *= scale;
      vtOut *= scale;
    }
    b.spin *= 0.4;
    b.follow *= 0.55;
  } else {
    vtOut = vt * 0.985;
  }

  if (axis === "x") {
    b.vx = -normalSign * vnOut;
    b.vz = vtOut;
  } else {
    b.vz = -normalSign * vnOut;
    b.vx = vtOut;
  }
  shot.cushion = Math.max(shot.cushion, incoming);
  if (shot.firstHit !== null) shot.railAfter = true;
  if (shot.firstHit === null && b.id !== 0) shot.railAfter = true;
}

function resolveBounds(b: Ball, shot: ShotTrack, beforeX: number, beforeZ: number) {
  if (b.potted) return;
  // A fast oblique center can cross a solid lip, then land within the side
  // slot in the same fixed tick. Check the actual segment at the cushion
  // plane before trusting that endpoint. Leave every other rail alone.
  const zRail = TABLE_W / 2 - BALL_R;
  if (Math.abs(beforeZ) <= zRail &&
      Math.abs(b.z) > zRail && Math.abs(b.x) < SIDE_CAPTURE_HALF_WIDTH) {
    const side = Math.sign(b.z);
    const f = (side * zRail - beforeZ) / (b.z - beforeZ);
    const xAtRail = beforeX + (b.x - beforeX) * f;
    if (Math.abs(xAtRail) >= SIDE_CAPTURE_HALF_WIDTH) {
      b.x = xAtRail;
      b.z = side * zRail;
      if (side * b.vz > 0) bounceCushion(b, shot, "z");
      return;
    }
  }
  if (tryPocket(b, shot)) return;
  const xLim = TABLE_L / 2 - BALL_R;
  const zLim = TABLE_W / 2 - BALL_R;
  if (Math.abs(b.x) <= xLim && Math.abs(b.z) <= zLim) return;
  const sideLane = Math.abs(b.x) < SIDE_CAPTURE_HALF_WIDTH && Math.abs(b.z) > zLim && Math.abs(b.z) <= SIDE_MOUTH_BACK_Z;
  if (sideLane || approachesCorner(b)) {
    if (b.vx * b.vx + b.vz * b.vz >= SLEEP_SPEED ** 2) return;
    // An underpowered approach can stop short of capture. Return its center
    // to the playable boundary without awarding a pot or a fictitious rail.
    b.x = Math.max(-xLim, Math.min(xLim, b.x));
    b.z = Math.max(-zLim, Math.min(zLim, b.z));
    return;
  }
  if (b.x > xLim) {
    b.x = xLim;
    if (b.vx > 0) bounceCushion(b, shot, "x");
  } else if (b.x < -xLim) {
    b.x = -xLim;
    if (b.vx < 0) bounceCushion(b, shot, "x");
  }
  if (b.potted) return;
  if (b.z > zLim) {
    b.z = zLim;
    if (b.vz > 0) bounceCushion(b, shot, "z");
  } else if (b.z < -zLim) {
    b.z = -zLim;
    if (b.vz < 0) bounceCushion(b, shot, "z");
  }
}

function collide(a: Ball, b: Ball, shot: ShotTrack) {
  if (a.potted || b.potted) return;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const d2 = dx * dx + dz * dz;
  const min = BALL_R * 2;
  if (d2 >= min * min || d2 < 1e-12) return;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const nz = dz / d;
  const overlap = min - d;
  a.x -= nx * overlap * 0.5;
  a.z -= nz * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.z += nz * overlap * 0.5;
  contactImpulse(a, b, shot, nx, nz);
}

function contactImpulse(a: Ball, b: Ball, shot: ShotTrack, nx: number, nz: number) {
  const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (rel <= 0.0001) return;

  const spA = Math.hypot(a.vx, a.vz);
  const spB = Math.hypot(b.vx, b.vz);
  const soft = rel < 0.08 || (spA < 0.12 && spB < 0.12);
  const e = soft ? 0 : BALL_E;
  const j = (rel * (1 + e)) / 2;
  a.vx -= j * nx;
  a.vz -= j * nz;
  b.vx += j * nx;
  b.vz += j * nz;
  shot.hit = Math.max(shot.hit, rel);

  const tx = -nz;
  const tz = nx;
  const relT = (a.vx - b.vx) * tx + (a.vz - b.vz) * tz;
  const mu = soft ? 0.02 : 0.07;
  const jt = Math.max(-mu * j, Math.min(mu * j, relT / 2));
  a.vx -= jt * tx;
  a.vz -= jt * tz;
  b.vx += jt * tx;
  b.vz += jt * tz;

  const cue = a.id === 0 ? a : b.id === 0 ? b : null;
  const other = a.id === 0 ? b : b.id === 0 ? a : null;
  if (cue && other && shot.firstHit === null) {
    shot.firstHit = other.id;
    const sp = Math.hypot(cue.vx, cue.vz);
    // Cue-relative tangent: equal-mass lateral impulse and recoil.
    const throwSpeed = cue.spin * 0.16 * sp * (cue === a ? 1 : -1);
    other.vx += tx * throwSpeed;
    other.vz += tz * throwSpeed;
    if (cue.follow) {
      const dirx = cue.vx === 0 && cue.vz === 0 ? nx : cue.vx;
      const dirz = cue.vx === 0 && cue.vz === 0 ? nz : cue.vz;
      const dl = Math.hypot(dirx, dirz) || 1;
      cue.vx += (dirx / dl) * cue.follow * 0.42;
      cue.vz += (dirz / dl) * cue.follow * 0.42;
      cue.follow *= 0.2;
    }
    cue.vx -= tx * throwSpeed;
    cue.vz -= tz * throwSpeed;
  }
}

function advanceBalls(balls: Ball[], dt: number, starts?: Float64Array): void {
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i]!;
    if (b.potted) continue;
    if (starts) { starts[i * 2] = b.x; starts[i * 2 + 1] = b.z; }
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 0) {
      const followCut = b.id === 0 ? b.follow * 0.45 : 0;
      const a = (0.82 + 0.18 * sp) * (1 - followCut);
      const ns = Math.max(0, sp - a * dt);
      const k = sp > 1e-8 ? ns / sp : 0;
      b.vx *= k;
      b.vz *= k;
      if (ns < MIN_SPEED) {
        b.vx = 0;
        b.vz = 0;
      }
    }
  }
}

// The solver is synchronous. Reuse 16 balls' worth of start positions for
// the normal rack without adding per-ball allocations to the fixed step.
const rackStarts = new Float64Array(16 * 2);

function discreteStep(balls: Ball[], dt: number, shot: ShotTrack): boolean {
  const starts = balls.length <= 16 ? rackStarts : new Float64Array(balls.length * 2);
  advanceBalls(balls, dt, starts);
  for (let iter = 0; iter < 4; iter++) {
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        collide(balls[i]!, balls[j]!, shot);
      }
    }
  }
  for (let i = 0; i < balls.length; i++) {
    resolveBounds(balls[i]!, shot, starts[2 * i]!, starts[2 * i + 1]!);
  }
  let awake = false;
  for (const b of balls) {
    if (b.potted) continue;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp < SLEEP_SPEED) {
      b.vx = 0;
      b.vz = 0;
    } else awake = true;
  }
  return !awake;
}

type SweptPair = { a: Ball; b: Ball; fraction: number; passedClosest: boolean };

/** First interior ball contact when endpoint response would miss it.
 * Retain the discrete solver for ordinary contacts, overlaps, and competing
 * rail/pocket events. This is a conservative correction, not full CCD.
 */
function firstMissedContact(balls: Ball[], dt: number): SweptPair | null {
  if (!Number.isFinite(dt) || dt <= 0) return null;
  const diameter2 = (2 * BALL_R) ** 2;
  const epsilon = 1e-12;
  let first: SweptPair | null = null;
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const left = balls[i]!, right = balls[j]!;
      if (left.potted || right.potted) continue;
      const a = left.id < right.id ? left : right;
      const b = left.id < right.id ? right : left;
      const x = b.x - a.x, z = b.z - a.z;
      const dx = (b.vx - a.vx) * dt, dz = (b.vz - a.vz) * dt;
      const gap2 = x * x + z * z - diameter2;
      const dot = x * dx + z * dz;
      if (gap2 < -epsilon || (gap2 <= epsilon && dot < 0)) return null;
      if (gap2 <= epsilon || dot >= 0) continue;
      const travel2 = dx * dx + dz * dz;
      if (travel2 <= 0) continue;
      const closest = -dot / travel2;
      const cx = x + dx * closest, cz = z + dz * closest;
      const chord2 = diameter2 - cx * cx - cz * cz;
      if (chord2 <= epsilon) continue;
      const entry = closest - Math.sqrt(chord2 / travel2);
      if (!(entry > 0 && entry < 1)) continue;
      if (!first || entry < first.fraction ||
          (entry === first.fraction && (a.id < first.a.id || (a.id === first.a.id && b.id < first.b.id)))) {
        first = { a, b, fraction: entry, passedClosest: closest <= 1 };
      }
    }
  }
  if (!first?.passedClosest) return null;
  const t = dt * first.fraction;
  const xRail = TABLE_L / 2 - BALL_R, zRail = TABLE_W / 2 - BALL_R;
  const xSafe = xRail - 0.004, zSafe = zRail - 0.004;
  for (const b of balls) {
    if (b.potted) continue;
    if (Math.max(Math.abs(b.x), Math.abs(b.x + b.vx * t)) >= xSafe ||
        Math.max(Math.abs(b.z), Math.abs(b.z + b.vz * t)) >= zSafe) {
      // A settled spectator on the playable side of a solid rail cannot
      // hit that rail before the first pair contact. Retain the conservative
      // fallback for participants, moving balls, jaws and off-table centers.
      if (b === first.a || b === first.b || b.vx !== 0 || b.vz !== 0 ||
          Math.abs(b.x) > xRail || Math.abs(b.z) > zRail || inJaw(b.x, b.z)) return null;
    }
  }
  return first;
}

type Interval = [number, number];
type CornerCapture = { ball: Ball; x: number; z: number };

/** Clip an open fraction interval by one straight-line lower bound. */
function aboveInterval(range: Interval, p: number, dp: number, minimum: number): Interval | null {
  let [lo, hi] = range;
  if (dp > 0) lo = Math.max(lo, (minimum - p) / dp);
  else if (dp < 0) hi = Math.min(hi, (minimum - p) / dp);
  else if (p <= minimum) return null;
  return lo < hi ? [lo, hi] : null;
}

/** An entire corner capture chord was skipped by the fixed-step endpoints.
 * This intentionally covers only short, outward, uninterrupted movement. */
function skippedCornerChord(ball: Ball, dt: number): CornerCapture | null {
  const x = Math.abs(ball.x), z = Math.abs(ball.z);
  const sx = Math.sign(ball.x), sz = Math.sign(ball.z);
  const jawX = TABLE_L / 2 - 0.1, jawZ = TABLE_W / 2 - 0.1;
  const railX = TABLE_L / 2 - BALL_R, railZ = TABLE_W / 2 - BALL_R;
  const dx = sx * ball.vx * dt, dz = sz * ball.vz * dt;
  if (x + Math.max(0, dx) <= jawX || z + Math.max(0, dz) <= jawZ || (dx <= 0 && dz <= 0)) return null;
  const travel2 = dx * dx + dz * dz;
  if (!(travel2 > 0 && travel2 <= BALL_R ** 2)) return null;
  const rx = x - CORNER_CENTER_X, rz = z - CORNER_CENTER_Z;
  const radius2 = CORNER_CAPTURE_RADIUS ** 2, eps = 1e-12;
  if (rx * rx + rz * rz <= radius2 + eps || (rx + dx) ** 2 + (rz + dz) ** 2 <= radius2 + eps) return null;
  const closest = -(rx * dx + rz * dz) / travel2;
  if (!(closest > 0 && closest < 1)) return null;
  const chord2 = radius2 - (rx + dx * closest) ** 2 - (rz + dz * closest) ** 2;
  if (chord2 <= eps) return null; // a tangent is not an entry
  const half = Math.sqrt(chord2 / travel2);
  const entry = closest - half, exit = closest + half;
  if (!(entry > 0 && exit < 1)) return null;
  let interval = aboveInterval([entry, exit], x, dx, jawX);
  if (interval) interval = aboveInterval(interval, z, dz, jawZ);
  if (!interval) return null;
  // Use the same near-cushion gate as tryPocket, with outward motion.
  const xEntry = dx > 0 ? aboveInterval(interval, x, dx, railX - 0.004) : null;
  const zEntry = dz > 0 ? aboveInterval(interval, z, dz, railZ - 0.004) : null;
  const capture = xEntry && zEntry ? (xEntry[0] <= zEntry[0] ? xEntry : zEntry) : xEntry ?? zEntry;
  if (!capture) return null;
  const f = (capture[0] + capture[1]) / 2; // strictly inside the open capture interval
  if ((x > railX || z > railZ) && !approachesCorner(ball)) return null;
  // Check earlier or current outgoing cushion crossings on this ray. An
  // already-outside center may have crossed a solid lip in an earlier R3
  // tick (before arriving in the broad jaw). Do not extend that old opening
  // into a new swept score. If the path has changed since that crossing,
  // we lack proof of a clean entry: err towards the previous solver.
  if (x > railX && dx <= 0 || z > railZ && dz <= 0) return null;
  if (dx > 0) {
    const t = (railX - x) / dx;
    if (t <= f && z + dz * t <= jawZ) return null;
  }
  if (dz > 0) {
    const t = (railZ - z) / dz;
    if (t <= f && x + dx * t <= jawX) return null;
  }
  return { ball, x: sx * (x + dx * f), z: sz * (z + dz * f) };
}

/** A conservative isolation proof. If *any* other possible rail, pocket,
 * or ball contact shares the tick, including contacts beyond the sample
 * entry, defer to the established solver. This is not a TOI event queue. */
function isolatedCornerCapture(balls: Ball[], dt: number): CornerCapture | null {
  if (!(dt > 0 && dt <= 1 / 240 + 1e-12)) return null;
  let capture: CornerCapture | null = null;
  for (const ball of balls) {
    if (ball.potted) continue;
    const event = skippedCornerChord(ball, dt);
    if (!event) continue;
    if (capture) return null;
    capture = event;
  }
  if (!capture) return null;
  const safeX = TABLE_L / 2 - BALL_R - 0.004, safeZ = TABLE_W / 2 - BALL_R - 0.004;
  const diameter2 = (2 * BALL_R) ** 2;
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i]!;
    if (a.potted) continue;
    if (a !== capture.ball && (Math.max(Math.abs(a.x), Math.abs(a.x + a.vx * dt)) >= safeX ||
      Math.max(Math.abs(a.z), Math.abs(a.z + a.vz * dt)) >= safeZ)) return null;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j]!;
      if (b.potted) continue;
      const x = b.x - a.x, z = b.z - a.z;
      const dx = (b.vx - a.vx) * dt, dz = (b.vz - a.vz) * dt;
      const travel2 = dx * dx + dz * dz;
      const f = travel2 > 0 ? Math.max(0, Math.min(1, -(x * dx + z * dz) / travel2)) : 0;
      if ((x + f * dx) ** 2 + (z + f * dz) ** 2 <= diameter2 + 1e-12) return null;
    }
  }
  return capture;
}

/** Advance one fixed step. Returns true when the table has fallen asleep. */
export function step(balls: Ball[], dt: number, shot: ShotTrack): boolean {
  const capture = isolatedCornerCapture(balls, dt);
  if (capture) {
    // No other event can compete, so credit this single skipped entry and
    // advance the unaffected balls at the usual timestep.
    capture.ball.x = capture.x;
    capture.ball.z = capture.z;
    pot(capture.ball, shot);
    return discreteStep(balls, dt, shot);
  }
  const event = firstMissedContact(balls, dt);
  if (!event) return discreteStep(balls, dt, shot);
  const t = dt * event.fraction;
  advanceBalls(balls, t);
  const dx = event.b.x - event.a.x, dz = event.b.z - event.a.z;
  const d = Math.hypot(dx, dz);
  contactImpulse(event.a, event.b, shot, dx / d, dz / d);
  return discreteStep(balls, dt - t, shot);
}

export function strike(cue: Ball, angle: number, power: number, spin: number, follow: number) {
  const speed = 0.48 + Math.max(0, Math.min(1, power)) * 5.1;
  cue.vx = Math.cos(angle) * speed;
  cue.vz = Math.sin(angle) * speed;
  cue.spin = Math.max(-1, Math.min(1, spin));
  cue.follow = Math.max(-1, Math.min(1, follow));
  cue.potted = false;
}

function canPlaceIgnoring(balls: Ball[], x: number, z: number, kitchenOnly: boolean, ignoreId: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (kitchenOnly && x > HEAD_STRING) return false;
  const inset = BALL_R + 0.006;
  if (Math.abs(x) > TABLE_L / 2 - inset) return false;
  if (Math.abs(z) > TABLE_W / 2 - inset) return false;
  if (inJaw(x, z)) return false;
  for (const b of balls) {
    if (b.potted || b.id === ignoreId) continue;
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < (BALL_R * 2 + 0.002) ** 2) return false;
  }
  return true;
}

export function canPlace(balls: Ball[], x: number, z: number, kitchenOnly: boolean): boolean {
  return canPlaceIgnoring(balls, x, z, kitchenOnly, 0);
}

/** Find a valid cue position without mutating balls. */
export function findCuePlacement(
  balls: Ball[],
  kitchenOnly: boolean,
  preferred: { x: number; z: number },
): { x: number; z: number } | null {
  if (canPlace(balls, preferred.x, preferred.z, kitchenOnly)) return { x: preferred.x, z: preferred.z };
  if (kitchenOnly && Number.isFinite(preferred.x) && preferred.x > HEAD_STRING) {
    const adjusted = { x: HEAD_STRING - 0.02, z: preferred.z };
    if (canPlace(balls, adjusted.x, adjusted.z, true)) return adjusted;
  }
  const fallback = { x: kitchenOnly ? HEAD_STRING - 0.06 : 0, z: 0.18 };
  if (canPlace(balls, fallback.x, fallback.z, kitchenOnly)) return fallback;
  const spacing = BALL_R * 2.2;
  const xMax = kitchenOnly ? HEAD_STRING : TABLE_L / 2;
  for (let z = -TABLE_W / 2 + spacing; z < TABLE_W / 2; z += spacing) {
    for (let x = -TABLE_L / 2 + spacing; x <= xMax; x += spacing) {
      if (canPlace(balls, x, z, kitchenOnly)) return { x, z };
    }
  }
  return null;
}

/** Preserve the usual spotting preference while validating every position against live balls. */
export function spotObjectBall(balls: Ball[], id: number, tries: number, gap: number, preferred?: readonly { x: number; z: number }[]): void {
  const ball = balls.find((b) => b.id === id);
  if (!ball) return;
  const at = (x: number, z: number) => {
    if (!canPlaceIgnoring(balls, x, z, false, id)) return false;
    ball.x = x;
    ball.z = z;
    ball.potted = false;
    ball.vx = 0;
    ball.vz = 0;
    ball.spin = 0;
    ball.follow = 0;
    return true;
  };
  if (preferred) {
    for (const point of preferred) if (at(point.x, point.z)) return;
  } else {
    for (let i = 0; i < tries; i++) if (at(FOOT_X - i * gap, 0)) return;
    if (at(FOOT_X, 0.12)) return;
  }
  const spacing = BALL_R * 2.2;
  for (let z = -TABLE_W / 2 + spacing; z < TABLE_W / 2; z += spacing) {
    for (let x = -TABLE_L / 2 + spacing; x < TABLE_L / 2; x += spacing) {
      if (at(x, z)) return;
    }
  }
  throw new Error(`No valid spot for ball ${id}`);
}

export function spotEight(balls: Ball[]) {
  spotObjectBall(balls, 8, 12, BALL_R * 2.1);
}

export type AimPoint = { x: number; z: number };
export type AimHit =
  | { kind: "ball"; x: number; z: number; id: number; t: number }
  | { kind: "rail"; x: number; z: number; nx: number; nz: number; t: number }
  | { kind: "none" };

/** Ray from a ball center. Object balls are treated as radius 2R. */
export function aimCast(balls: Ball[], ox: number, oz: number, angle: number, ignore: number): AimHit {
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  let best: AimHit = { kind: "none" };
  let bestT = 3.2;
  const rr = (BALL_R * 2) ** 2;
  for (const b of balls) {
    if (b.potted || b.id === ignore) continue;
    const fx = b.x - ox;
    const fz = b.z - oz;
    const forward = fx * dx + fz * dz;
    const gap2 = fx * fx + fz * fz - rr;
    const cross = fx * dz - fz * dx;
    const chord2 = rr - cross * cross;
    // Match the swept contact's tangent tolerance. Reject behind/overlapping
    // targets, but a real settled ball can be much closer than one millimetre.
    if (forward <= 0 || gap2 < -1e-12 || chord2 <= 1e-12) continue;
    // Stable near root: avoid subtracting almost equal terms for a tiny gap.
    // Only round numerical touching (within the squared-distance tolerance)
    // to zero; inward contact at t=0 is a valid first encounter.
    const t = Math.max(0, gap2) / (forward + Math.sqrt(chord2));
    if (t < bestT) {
      bestT = t;
      best = { kind: "ball", x: ox + dx * t, z: oz + dz * t, id: b.id, t };
    }
  }

  const xL = -TABLE_L / 2 + BALL_R;
  const xR = TABLE_L / 2 - BALL_R;
  const zB = -TABLE_W / 2 + BALL_R;
  const zT = TABLE_W / 2 - BALL_R;
  const walls: { t: number; x: number; z: number; nx: number; nz: number }[] = [];
  if (dx > 1e-6) {
    const t = (xR - ox) / dx;
    const z = oz + dz * t;
    if (t > 0 && Math.abs(z) <= zT) walls.push({ t, x: xR, z, nx: -1, nz: 0 });
  } else if (dx < -1e-6) {
    const t = (xL - ox) / dx;
    const z = oz + dz * t;
    if (t > 0 && Math.abs(z) <= zT) walls.push({ t, x: xL, z, nx: 1, nz: 0 });
  }
  if (dz > 1e-6) {
    const t = (zT - oz) / dz;
    const x = ox + dx * t;
    if (t > 0 && Math.abs(x) <= xR) walls.push({ t, x, z: zT, nx: 0, nz: -1 });
  } else if (dz < -1e-6) {
    const t = (zB - oz) / dz;
    const x = ox + dx * t;
    if (t > 0 && Math.abs(x) <= xR) walls.push({ t, x, z: zB, nx: 0, nz: 1 });
  }
  walls.sort((a, b) => a.t - b.t);
  const wall = walls[0];
  if (wall && wall.t < bestT) {
    return { kind: "rail", x: wall.x, z: wall.z, nx: wall.nx, nz: wall.nz, t: wall.t };
  }
  return best;
}

export function moving(balls: Ball[]): boolean {
  return balls.some((b) => !b.potted && (Math.abs(b.vx) > 0 || Math.abs(b.vz) > 0));
}
