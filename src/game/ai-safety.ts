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

  const xr = TABLE_L / 2 - BALL_R, zr = TABLE_W / 2 - BALL_R;
  // Direct then one-cushion images. Real physics, not the geometric image, decides legality.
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
    const offsets = image === 0 ? [0, -.02, .02] : [0, -.015, .015, -.03, .03];
    for (const offset of offsets) for (const power of [.55, .75]) {
      if (attempts >= maxTrials || ticks >= maxTicks || maxTrialTicks === 0) return noPlan("budget");
      attempts++;
      // Neutral deterministic angle adjustment, retaining level-specific power scaling.
      const plan = shapeShot({ angle: base + offset, power, place: null }, level, () => .5);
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
  }
  return noPlan(attempts >= maxTrials || ticks >= maxTicks ? "budget" : "exhausted");
}
