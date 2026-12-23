import { chooseShotDetailed, type PlannedShot } from "./ai.ts";
import { moving, type Ball } from "./physics.ts";
import { shapeShot, type ClubLevel } from "./difficulty.ts";
import type { Group } from "./rules.ts";
import type { EightPlan } from "./ai-eight-guard-protocol.ts";
export type RivalPreparation =
  | { kind: "ready"; plan: PlannedShot | null; calledPocket: number | null }
  | { kind: "search"; balls: Ball[]; level: ClubLevel; fallback: PlannedShot };
/** Legacy direct preparation and nine-ball safety dispatch. No simulation on the UI thread. */
export function prepareRivalShot(
  balls: Ball[], group: Group | null, open: boolean,
  ballInHand: boolean, kitchenOnly: boolean, level: ClubLevel, nineBall: boolean, onlyId?: number,
): RivalPreparation {
  const choice = chooseShotDetailed(balls, group, open, ballInHand, kitchenOnly, onlyId);
  if (!choice) return { kind: "ready", plan: null, calledPocket: null };
  const fallback = shapeShot(choice.plan, level);
  if (!nineBall || ballInHand || onlyId === undefined || choice.kind !== "fallback" || moving(balls))
    return { kind: "ready", plan: fallback, calledPocket: nineBall ? null : choice.calledPocket };
  return { kind: "search", balls: balls.map(ball => ({ ...ball })), level, fallback };
}

export type GuardAwarePreparation = RivalPreparation |
  { kind: "guard-eight"; balls: Ball[]; group: Group; original: EightPlan; alternative: EightPlan };

/** Live view adapter. The alternate sharp-eight fallback needs an actual
 * worker decision; the original planner remains the fail-closed baseline. */
export function prepareRivalShotWithEightGuard(
  balls: Ball[], group: Group | null, open: boolean,
  ballInHand: boolean, kitchenOnly: boolean, level: ClubLevel, nineBall: boolean, onlyId?: number,
): GuardAwarePreparation {
  if (nineBall || level !== "sharp" || !group || open || ballInHand || onlyId !== undefined || moving(balls))
    return prepareRivalShot(balls, group, open, ballInHand, kitchenOnly, level, nineBall, onlyId);
  const choice = chooseShotDetailed(balls, group, open, ballInHand, kitchenOnly, onlyId, true);
  if (!choice) return { kind: "ready", plan: null, calledPocket: null };
  // Sharp shaping uses one random draw. Share precisely that sample across
  // both alternatives, so the baseline keeps its original RNG stream.
  const sample = Math.random();
  const original = shapeShot(choice.plan, level, () => sample);
  const alternative = choice.alternative;
  if (!alternative || original.place !== null)
    return { kind: "ready", plan: original, calledPocket: choice.calledPocket };
  const shaped = shapeShot(alternative.plan, level, () => sample);
  if (shaped.place !== null)
    return { kind: "ready", plan: original, calledPocket: choice.calledPocket };
  return {
    kind: "guard-eight", balls: balls.map(b => ({ ...b })), group,
    original: { plan: { ...original, place: null }, calledPocket: choice.calledPocket },
    alternative: { plan: { ...shaped, place: null }, calledPocket: alternative.calledPocket },
  };
}
