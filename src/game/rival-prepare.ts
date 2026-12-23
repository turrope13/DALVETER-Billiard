import { chooseShotDetailed, type PlannedShot } from "./ai.ts";
import { moving, type Ball } from "./physics.ts";
import { shapeShot, type ClubLevel } from "./difficulty.ts";
import type { Group } from "./rules.ts";
export type RivalPreparation =
  | { kind: "ready"; plan: PlannedShot | null; calledPocket: number | null }
  | { kind: "search"; balls: Ball[]; level: ClubLevel; fallback: PlannedShot };
/** Direct and non-9-ball paths stay synchronous. No safety simulation on UI thread. */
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
