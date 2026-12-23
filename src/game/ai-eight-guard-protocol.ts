import type { Ball } from "./physics.ts";
import type { Group } from "./rules.ts";

/** Already shaped plans. The worker decides, never returns a new stroke/call. */
export type EightPlan = { plan: { angle: number; power: number; place: null }; calledPocket: number };
export type EightGuardRequest = {
  type: "compare-eight"; id: number; balls: Ball[]; group: Group;
  original: EightPlan; alternative: EightPlan;
};
export type EightGuardResult = { status: "accept" | "reject" | "budget" | "not-ready"; attempts: number; ticks: number };
export type EightGuardReply =
  | { type: "eight-result"; id: number; result: EightGuardResult }
  | { type: "error"; id: number };

export const EIGHT_MAX_TRIAL_TICKS = 600;
export const EIGHT_MAX_TICKS = 1200;
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function guardRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}
export function guardId(v: unknown): v is number {
  return finite(v) && Number.isSafeInteger(v) && v >= 1;
}
export function eightPlanValid(v: unknown): v is EightPlan {
  return guardRecord(v) && finite(v.calledPocket) && Number.isInteger(v.calledPocket) &&
    v.calledPocket >= 0 && v.calledPocket <= 5 && guardRecord(v.plan) &&
    finite(v.plan.angle) && Math.abs(v.plan.angle) <= Math.PI + .1 &&
    v.plan.power === .38 * 1.06 && v.plan.place === null;
}
export function eightBallValid(v: unknown): v is Ball {
  return guardRecord(v) && finite(v.id) && Number.isInteger(v.id) && v.id >= 0 && v.id <= 15 &&
    finite(v.x) && finite(v.z) && finite(v.vx) && finite(v.vz) &&
    finite(v.spin) && finite(v.follow) && typeof v.potted === "boolean";
}
export function matchingEightReply(value: unknown, id: number): EightGuardReply | "malformed" | null {
  if (!guardRecord(value) || value.id !== id) return null;
  if (value.type === "error") return { type: "error", id };
  if (value.type !== "eight-result" || !guardRecord(value.result)) return "malformed";
  const r = value.result;
  // A decision payload may not smuggle a new shot/call or exceed the budget.
  if (Object.keys(r).some(k => k !== "status" && k !== "attempts" && k !== "ticks") ||
      !finite(r.attempts) || !Number.isSafeInteger(r.attempts) || r.attempts < 0 || r.attempts > 2 ||
      !finite(r.ticks) || !Number.isSafeInteger(r.ticks) || r.ticks < 0 ||
      r.ticks > r.attempts * EIGHT_MAX_TRIAL_TICKS || r.ticks > EIGHT_MAX_TICKS ||
      r.ticks < r.attempts) return "malformed";
  if ((r.status === "accept" || r.status === "reject") && r.attempts === 2 ||
      r.status === "budget" || (r.status === "not-ready" && r.attempts === 0 && r.ticks === 0)) {
    return { type: "eight-result", id, result: { status: r.status, attempts: r.attempts, ticks: r.ticks } };
  }
  return "malformed";
}
