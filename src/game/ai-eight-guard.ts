import { BALL_R, TABLE_L, TABLE_W, makeTrack, moving, step, strike, type Ball } from "./physics.ts";
import { judge, type Group, type Verdict } from "./rules.ts";
import { creditClubPots } from "./callshot.ts";
import {
  EIGHT_MAX_TRIAL_TICKS, EIGHT_MAX_TICKS, eightBallValid, eightPlanValid,
  guardId, guardRecord, type EightGuardReply, type EightGuardResult, type EightPlan,
} from "./ai-eight-guard-protocol.ts";

const DT = 1 / 240;
type Limits = { ticks?: number; ticksPerTrial?: number };
type Trial =
  | { settled: false; ticks: number }
  | { settled: true; ticks: number; raw: Verdict; called: Verdict; scratch: boolean };
const owned = (b: Ball, group: Group) => !b.potted && (group === "solids" ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15);
function validSnapshot(source: readonly Ball[]): boolean {
  if (source.length > 16 || !source.every(eightBallValid) || new Set(source.map(b => b.id)).size !== source.length) return false;
  return source.every(b => b.potted ||
    Math.abs(b.x) <= TABLE_L / 2 + BALL_R && Math.abs(b.z) <= TABLE_W / 2 + BALL_R &&
    Math.abs(b.spin) <= 1 && Math.abs(b.follow) <= 1);
}
function budget(value: number | undefined, maximum: number): number {
  return value === undefined ? maximum :
    Number.isSafeInteger(value) && value >= 0 ? Math.min(value, maximum) : 0;
}
function trial(source: readonly Ball[], group: Group, shot: EightPlan, limit: number): Trial {
  const balls = source.map(b => ({ ...b }));
  const track = makeTrack();
  strike(balls.find(b => b.id === 0)!, shot.plan.angle, shot.plan.power, 0, 0);
  let ticks = 0, settled = false;
  for (; ticks < limit;) {
    const asleep = step(balls, DT, track); ticks++;
    if (asleep && !moving(balls)) { settled = true; break; }
  }
  if (!settled) return { settled, ticks };
  const raw = judge({ balls, ...track, group, open: false, isBreak: false });
  // Identical credited-pot/spotting adapter used by the live table.
  const calledBalls = balls.map(b => ({ ...b }));
  const credited = creditClubPots(calledBalls, track.potted, shot.calledPocket);
  const called = judge({ balls: calledBalls, ...track, potted: credited, group, open: false, isBreak: false });
  return { settled, ticks, raw, called, scratch: track.cuePotted };
}

/** Strict paired comparison of final, already-shaped neutral-cue strokes.
 * Reject if either trial is incomplete. Never call this on the UI thread. */
export function compareEightFallback(
  source: readonly Ball[], group: Group, original: EightPlan, alternative: EightPlan, limits: Limits = {},
): EightGuardResult {
  let attempts = 0, ticks = 0;
  const result = (status: EightGuardResult["status"]): EightGuardResult => ({ status, attempts, ticks });
  if ((group !== "solids" && group !== "stripes") || !validSnapshot(source) ||
      !eightPlanValid(original) || !eightPlanValid(alternative) ||
      !source.some(b => b.id === 0 && !b.potted) || !source.some(b => b.id === 8 && !b.potted) ||
      source.filter(b => owned(b, group)).length < 2 || moving(source as Ball[])) return result("not-ready");
  const maxTicks = budget(limits.ticks, EIGHT_MAX_TICKS), per = budget(limits.ticksPerTrial, EIGHT_MAX_TRIAL_TICKS);
  if (maxTicks === 0 || per === 0) return result("budget");
  attempts++;
  const base = trial(source, group, original, Math.min(per, maxTicks));
  ticks += base.ticks;
  if (!base.settled || ticks >= maxTicks) return result("budget");
  attempts++;
  const next = trial(source, group, alternative, Math.min(per, maxTicks - ticks));
  ticks += next.ticks;
  if (!next.settled) return result("budget");
  if (next.raw.loss || next.called.loss || next.scratch || next.raw.foul || next.called.foul ||
      (base.raw.win && !next.raw.win) || (base.called.win && !next.called.win) ||
      (!base.raw.foul && !base.raw.loss && !base.called.foul && !base.called.loss)) return result("reject");
  return result("accept");
}

export function runEightGuardRequest(message: unknown): EightGuardReply | null {
  if (!guardRecord(message) || message.type !== "compare-eight" || !guardId(message.id)) return null;
  const id = message.id, balls = message.balls, group = message.group;
  if (!Array.isArray(balls) || !validSnapshot(balls) || (group !== "solids" && group !== "stripes") ||
      !eightPlanValid(message.original) || !eightPlanValid(message.alternative)) return { type: "error", id };
  try { return { type: "eight-result", id, result: compareEightFallback(balls, group, message.original, message.alternative) }; }
  catch { return { type: "error", id }; }
}
