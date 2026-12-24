import type { Ball } from "./physics.ts";
import type { ClubLevel } from "./difficulty.ts";
import type { PlannedShot } from "./ai.ts";
import { findNineSafety, verifyNineDirectAndSearch, guardedNineCountersValid, matchesGuardedNineCandidate, type SafetyResult } from "./ai-safety.ts";

export type SafetyRequest = { type: "search"; id: number; balls: Ball[]; level: ClubLevel } |
  { type: "verify-direct"; id: number; balls: Ball[]; level: ClubLevel; original: PlannedShot };
export type SafetyReply =
  | { type: "result" | "verified-direct-result"; id: number; result: SafetyResult }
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
  if (!record(message) || (message.type !== "search" && message.type !== "verify-direct") || !finite(message.id) ||
      !Number.isSafeInteger(message.id) || message.id < 1) return null;
  const id = message.id;
  const balls = message.balls;
  const level = message.level;
  if (!Array.isArray(balls) || balls.length > 10 || !balls.every(isBall) ||
      (level !== "soft" && level !== "club" && level !== "sharp")) return { type: "error", id };
  if (message.type === "verify-direct") {
    const p = message.original;
    if (level !== "sharp" || !record(p) || p.place !== null || !finite(p.angle) ||
        !finite(p.power) || p.power < 0 || p.power > 1) return { type: "error", id };
    try { return { type: "verified-direct-result", id, result: verifyNineDirectAndSearch(balls, { angle: p.angle, power: p.power, place: null }) }; }
    catch { return { type: "error", id }; }
  }
  try { return { type: "result", id, result: findNineSafety(balls, level) }; }
  catch { return { type: "error", id }; }
}
export function matchingReply(value: unknown, id: number,
  direct?: { balls: readonly Ball[]; level: ClubLevel }): SafetyReply | "malformed" | null {
  if (!record(value) || value.id !== id) return null; // stale/unrelated message
  if (value.type === "error") return { type: "error", id };
  const expectedType = direct ? "verified-direct-result" : "result";
  if (value.type !== expectedType || !record(value.result)) return "malformed";
  const r = value.result;
  if (!finite(r.attempts) || !Number.isSafeInteger(r.attempts) || r.attempts < 0 || r.attempts > 48 ||
      !finite(r.ticks) || !Number.isSafeInteger(r.ticks) || r.ticks < 0 || r.ticks > 12000) return "malformed";
  if (direct && (direct.level !== "sharp" || !guardedNineCountersValid(r.attempts, r.ticks))) return "malformed";
  if (r.status === "found") {
    const p = r.plan;
    if (!record(p) || !finite(p.angle) || !finite(p.power) || p.power < 0 || p.power > 1 || p.place !== null) return "malformed";
    const plan = { angle: p.angle, power: p.power, place: null };
    if (direct && !matchesGuardedNineCandidate(direct.balls, r.attempts, plan)) return "malformed";
    return { type: expectedType, id, result: { status: "found", plan, attempts: r.attempts, ticks: r.ticks } };
  }
  if ((r.status === "exhausted" || r.status === "budget" || r.status === "not-ready") && r.plan === null)
    return { type: expectedType, id, result: { status: r.status, plan: null, attempts: r.attempts, ticks: r.ticks } };
  return "malformed";
}
