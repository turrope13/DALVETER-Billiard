import type { Ball } from "./physics.ts";
import type { ClubLevel } from "./difficulty.ts";
import { findNineSafety, type SafetyResult } from "./ai-safety.ts";

export type SafetyRequest = { type: "search"; id: number; balls: Ball[]; level: ClubLevel };
export type SafetyReply =
  | { type: "result"; id: number; result: SafetyResult }
  | { type: "error"; id: number };
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function isBall(value: unknown): value is Ball {
  if (!record(value)) return false;
  return Number.isInteger(value.id) && finite(value.x) && finite(value.z) &&
    finite(value.vx) && finite(value.vz) && finite(value.spin) &&
    finite(value.follow) && typeof value.potted === "boolean";
}
/** Worker side: no browser or game-store state is read or mutated. */
export function runSafetyRequest(message: unknown): SafetyReply | null {
  if (!record(message) || message.type !== "search" || !finite(message.id) ||
      !Number.isSafeInteger(message.id) || message.id < 1) return null;
  const id = message.id;
  const balls = message.balls;
  const level = message.level;
  if (!Array.isArray(balls) || balls.length > 10 || !balls.every(isBall) ||
      (level !== "soft" && level !== "club" && level !== "sharp")) return { type: "error", id };
  try { return { type: "result", id, result: findNineSafety(balls, level) }; }
  catch { return { type: "error", id }; }
}
export function matchingReply(value: unknown, id: number): SafetyReply | "malformed" | null {
  if (!record(value) || value.id !== id) return null; // stale/unrelated message
  if (value.type === "error") return { type: "error", id };
  if (value.type !== "result" || !record(value.result)) return "malformed";
  const r = value.result;
  if (!finite(r.attempts) || !Number.isSafeInteger(r.attempts) || r.attempts < 0 || r.attempts > 48 ||
      !finite(r.ticks) || !Number.isSafeInteger(r.ticks) || r.ticks < 0 || r.ticks > 12000) return "malformed";
  if (r.status === "found") {
    const p = r.plan;
    if (!record(p) || !finite(p.angle) || !finite(p.power) || p.power < 0 || p.power > 1 || p.place !== null) return "malformed";
    return { type: "result", id, result: { status: "found", plan: { angle: p.angle, power: p.power, place: null }, attempts: r.attempts, ticks: r.ticks } };
  }
  if ((r.status === "exhausted" || r.status === "budget" || r.status === "not-ready") && r.plan === null)
    return { type: "result", id, result: { status: r.status, plan: null, attempts: r.attempts, ticks: r.ticks } };
  return "malformed";
}
