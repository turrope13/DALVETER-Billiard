import { BALL_R, TABLE_L, TABLE_W, makeTrack, moving, step, strike, type Ball } from "./physics.ts";
import { judgeNine, lowestUp } from "./nine.ts";
import { shapeShot, type ClubLevel } from "./difficulty.ts";
import type { PlannedShot } from "./ai.ts";

const MAX_TRIALS = 48;
const MAX_TOTAL_TICKS = 12_000;
const MAX_TRIAL_TICKS = 1_440;
const DT = 1 / 240;

type Limits = { trials?: number; ticks?: number; ticksPerTrial?: number };
type Stats = { attempts: number; ticks: number };
export type SafetyResult = Stats & (
  | { status: "found"; plan: PlannedShot }
  | { status: "not-ready" | "budget" | "exhausted"; plan: null }
);

function limit(value: number | undefined, maximum: number): number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0
    ? Math.min(value, maximum)
    : maximum;
}

const DIRECT_OFFSETS = [0, -.02, .02] as const;
const CUSHION_OFFSETS = [0, -.015, .015, -.03, .03] as const;
const SAFETY_POWERS = [.55, .75] as const;
const MAX_GUARDED_ATTEMPTS = Math.min(MAX_TRIALS, 1 + (DIRECT_OFFSETS.length + 4 * CUSHION_OFFSETS.length) * SAFETY_POWERS.length);
/** Shared deterministic candidate order, identical to the existing Nine search.
 * This generates only geometry and neutral shaping, never simulates physics. */
function* safetyCandidates(cue: Ball, target: Ball, level: ClubLevel): Generator<PlannedShot> {
  const xr = TABLE_L / 2 - BALL_R, zr = TABLE_W / 2 - BALL_R;
  const images = [
    { x: target.x, z: target.z },
    { x: target.x, z: 2 * zr - target.z },
    { x: target.x, z: -2 * zr - target.z },
    { x: 2 * xr - target.x, z: target.z },
    { x: -2 * xr - target.x, z: target.z },
  ];
  for (let image = 0; image < images.length; image++) {
    const point = images[image]!;
    const base = Math.atan2(point.z - cue.z, point.x - cue.x);
    const offsets = image === 0 ? DIRECT_OFFSETS : CUSHION_OFFSETS;
    for (const offset of offsets) for (const power of SAFETY_POWERS)
      yield shapeShot({ angle: base + offset, power, place: null }, level, () => .5);
  }
}
/** Guarded replies account for the original trial and every attempted safety
 * trial, each of which runs at least one tick and no more than the per-trial cap. */
export function guardedNineCountersValid(attempts: number, ticks: number): boolean {
  return Number.isSafeInteger(attempts) && Number.isSafeInteger(ticks) &&
    attempts >= 0 && attempts <= MAX_GUARDED_ATTEMPTS && ticks >= attempts &&
    ticks <= Math.min(MAX_TOTAL_TICKS, attempts * MAX_TRIAL_TICKS);
}
/** A verified found reply is admissible only when its saved board and reported
 * trial ordinal identify this exact Sharp plan. One earlier attempt is the
 * original; trial 2 is the first safety candidate. No physics on this path. */
export function matchesGuardedNineCandidate(source: readonly Ball[], attempts: number, plan: PlannedShot): boolean {
  if (!Number.isSafeInteger(attempts) || attempts < 2 || attempts > MAX_GUARDED_ATTEMPTS || plan.place !== null) return false;
  const cue = source.find(b => b.id === 0 && !b.potted), lowest = lowestUp([...source]);
  const target = source.find(b => b.id === lowest && !b.potted);
  if (!cue || !target) return false;
  let ordinal = 2;
  for (const expected of safetyCandidates(cue, target, "sharp")) {
    if (ordinal++ === attempts) return plan.angle === expected.angle && plan.power === expected.power;
  }
  return false;
}

/** Bounded deterministic non-pot safety search for a settled 9-ball table, no ball-in-hand.
 * The returned plan is already difficulty-shaped; play exactly it, without reshaping.
 * Null means no validated candidate in this limited search, not that no legal shot exists.
 */
export function findNineSafety(
  source: readonly Ball[], level: ClubLevel, limits: Limits = {},
): SafetyResult {
  const maxTrials = limit(limits.trials, MAX_TRIALS);
  const maxTicks = limit(limits.ticks, MAX_TOTAL_TICKS);
  const maxTrialTicks = limit(limits.ticksPerTrial, MAX_TRIAL_TICKS);
  let attempts = 0, ticks = 0;
  const noPlan = (status: "not-ready" | "budget" | "exhausted"): SafetyResult =>
    ({ status, plan: null, attempts, ticks });
  const snapshot = source.map(ball => ({ ...ball }));
  if (snapshot.some(ball => !Number.isInteger(ball.id) || ball.id < 0 || ball.id > 9) ||
      new Set(snapshot.map(ball => ball.id)).size !== snapshot.length) return noPlan("not-ready");
  const cue = snapshot.find(ball => ball.id === 0 && !ball.potted);
  const lowest = lowestUp(snapshot);
  const target = snapshot.find(ball => ball.id === lowest && !ball.potted);
  if (!cue || !target || moving(snapshot)) return noPlan("not-ready");

  for (const plan of safetyCandidates(cue, target, level)) {
    if (attempts >= maxTrials || ticks >= maxTicks || maxTrialTicks === 0) return noPlan("budget");
    attempts++;
    const balls = snapshot.map(ball => ({ ...ball }));
    const trialCue = balls.find(ball => ball.id === 0)!;
    const shot = makeTrack();
    strike(trialCue, plan.angle, plan.power, 0, 0);
    let settled = false, invalid = false;
    for (let i = 0; i < maxTrialTicks && ticks < maxTicks; i++) {
      const asleep = step(balls, DT, shot);
      ticks++;
      if ((shot.firstHit !== null && shot.firstHit !== lowest) || shot.cuePotted) {
        invalid = true; break;
      }
      if (asleep && !moving(balls)) { settled = true; break; }
    }
    if (invalid || !settled) continue;
    const verdict = judgeNine({ balls, ...shot });
    if (!verdict.foul && !verdict.win && !verdict.continueTurn) {
      return { status: "found", plan, attempts, ticks };
    }
  }
  return noPlan(attempts >= maxTrials || ticks >= maxTicks ? "budget" : "exhausted");
}

/** Sharp Nine direct shot risk guard. A ray warning does not authorize any
 * substitution. Execute exactly the saved shot on a private copy until its
 * first contact. The actual wrong-lowest contact is an irreversible foul.
 * If the correct ball is first, no substitution, even if a safety exists.
 * The original trial and subsequent search share the existing bounds. */
export function verifyNineDirectAndSearch(source: readonly Ball[], original: PlannedShot): SafetyResult {
  let ticks = 0, attempts = 0;
  const noPlan = (status: "not-ready" | "budget"): SafetyResult => ({ status, plan: null, attempts, ticks });
  if (original.place !== null || !Number.isFinite(original.angle) || !Number.isFinite(original.power) ||
      original.power < 0 || original.power > 1 || source.length > 10 ||
      source.some(ball => !Number.isInteger(ball.id) || ball.id < 0 || ball.id > 9 ||
        ![ball.x, ball.z, ball.vx, ball.vz, ball.spin, ball.follow].every(Number.isFinite)) ||
      new Set(source.map(ball => ball.id)).size !== source.length) return noPlan("not-ready");
  const balls = source.map(ball => ({ ...ball })), cue = balls.find(ball => ball.id === 0 && !ball.potted);
  const required = lowestUp(balls);
  if (!cue || required === null || moving(balls)) return noPlan("not-ready");
  const track = makeTrack(); attempts++;
  strike(cue, original.angle, original.power, 0, 0);
  while (ticks < MAX_TRIAL_TICKS && ticks < MAX_TOTAL_TICKS) {
    const asleep = step(balls, DT, track); ticks++;
    if (track.firstHit !== null) {
      if (track.firstHit === required) return noPlan("not-ready");
      const safety = findNineSafety(source, "sharp", { trials: MAX_TRIALS - attempts, ticks: MAX_TOTAL_TICKS - ticks });
      return { ...safety, attempts: safety.attempts + attempts, ticks: safety.ticks + ticks };
    }
    if (track.cuePotted || (asleep && !moving(balls))) return noPlan("not-ready");
  }
  return noPlan("budget");
}
