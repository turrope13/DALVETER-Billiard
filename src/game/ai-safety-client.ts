import type { Ball } from "./physics.ts";
import type { ClubLevel } from "./difficulty.ts";
import type { PlannedShot } from "./ai.ts";
import { matchingReply, type SafetyRequest } from "./ai-safety-protocol.ts";
import { matchingEightReply, type EightGuardRequest, type EightPlan } from "./ai-eight-guard-protocol.ts";
import type { Group } from "./rules.ts";

type WorkerPort = Pick<Worker, "postMessage" | "terminate" | "onmessage" | "onmessageerror" | "onerror">;
type WorkerFactory = () => WorkerPort | null;
type Timers = { set(fn: () => void, ms: number): unknown; clear(id: unknown): void };
const timers: Timers = { set: (fn, ms) => globalThis.setTimeout(fn, ms), clear: id => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>) };
const copyPlan = (plan: PlannedShot): PlannedShot => ({ ...plan, place: plan.place && { ...plan.place } });
const copyEight = (shot: EightPlan): EightPlan => ({ plan: { ...shot.plan }, calledPocket: shot.calledPocket });
type FallbackReason = "unavailable" | "error" | "cancelled" | "timeout" | "exhausted" | "budget" | "not-ready" | "rejected";
export type WorkerResolution =
  | { requestId: number; source: "safety"; plan: PlannedShot; attempts: number; ticks: number }
  | { requestId: number; source: "fallback"; plan: PlannedShot; reason: FallbackReason };
export type EightWorkerResolution =
  | { requestId: number; source: "guarded-eight"; shot: EightPlan; attempts: number; ticks: number }
  | { requestId: number; source: "fallback"; shot: EightPlan; reason: FallbackReason };
type Decision<T> = { result: T } | { reason: FallbackReason } | null;
type Active = { id: number; worker: WorkerPort; timer: unknown; fallback(reason: FallbackReason): void };
/** One in-flight search; cancel/replace invalidates generation even if old promise resolves. */
export class SafetyWorkerClient {
  private sequence = 0;
  private active: Active | null = null;
  private readonly timeoutMs: number;
  private readonly factory: WorkerFactory;
  private readonly clock: Timers;
  constructor(factory: WorkerFactory, timeoutMs = 350, clock: Timers = timers) {
    this.factory = factory;
    this.clock = clock;
    this.timeoutMs = Number.isFinite(timeoutMs) ? Math.min(350, Math.max(0, timeoutMs)) : 350;
  }
  isLatest(id: number): boolean { return id === this.sequence; }
  cancel(): void {
    this.sequence++;
    this.active?.fallback("cancelled");
  }
  search(balls: readonly Ball[], level: ClubLevel, fallback: PlannedShot, verifyDirect = false): Promise<WorkerResolution> {
    const savedFallback = copyPlan(fallback);
    // Keep an independent immutable-by-ownership snapshot for validating the
    // exact deterministic plan ordinal in the scoped direct result.
    const direct = verifyDirect ? { balls: balls.map(ball => ({ ...ball })), level } : undefined;
    // A distinct request type makes an older worker fail closed by timeout;
    // it must not accidentally run an unconditional legacy safety search.
    return this.start<WorkerResolution>(
      id => direct ? { type: "verify-direct", id, balls: direct.balls.map(ball => ({ ...ball })), level, original: copyPlan(savedFallback) }
        : { type: "search", id, balls: balls.map(ball => ({ ...ball })), level },
      (data, id) => {
        const reply = matchingReply(data, id, direct);
        if (!reply) return null;
        if (reply === "malformed" || reply.type === "error") return { reason: "error" };
        const result = reply.result;
        if (result.status !== "found") return { reason: result.status };
        return { result: { requestId: id, source: "safety", plan: result.plan, attempts: result.attempts, ticks: result.ticks } };
      },
      (id, reason) => ({ requestId: id, source: "fallback", plan: savedFallback, reason }),
    );
  }
  compareEight(balls: readonly Ball[], group: Group, original: EightPlan, alternative: EightPlan): Promise<EightWorkerResolution> {
    const savedOriginal = copyEight(original), savedAlternative = copyEight(alternative);
    return this.start<EightWorkerResolution>(
      id => ({ type: "compare-eight", id, balls: balls.map(ball => ({ ...ball })), group,
        original: copyEight(savedOriginal), alternative: copyEight(savedAlternative) }),
      (data, id) => {
        const reply = matchingEightReply(data, id);
        if (!reply) return null;
        if (reply === "malformed" || reply.type === "error") return { reason: "error" };
        const r = reply.result;
        if (r.status !== "accept") return { reason: r.status === "reject" ? "rejected" : r.status };
        // No plan or call comes from the response. Authorize only the exact
        // alternative saved at dispatch, alongside its own pre-shot call.
        return { result: { requestId: id, source: "guarded-eight", shot: savedAlternative, attempts: r.attempts, ticks: r.ticks } };
      },
      (id, reason) => ({ requestId: id, source: "fallback", shot: savedOriginal, reason }),
    );
  }
  /** One generation and one cancellation/watchdog path for both jobs. */
  private start<T>(
    request: (id: number) => SafetyRequest | EightGuardRequest,
    accept: (data: unknown, id: number) => Decision<T>,
    fallback: (id: number, reason: FallbackReason) => T,
  ): Promise<T> {
    const id = ++this.sequence;
    const previous = this.active;
    if (previous) previous.fallback("cancelled");
    let worker: WorkerPort | null = null;
    try { worker = this.factory(); } catch { /* worker unsupported or blocked */ }
    if (!worker) return Promise.resolve(fallback(id, "unavailable"));
    const port = worker;
    return new Promise(resolve => {
      const current: Active = { id, worker: port, timer: undefined, fallback: reason => finish(fallback(id, reason)) };
      const finish = (result: T) => {
        if (this.active !== current) return;
        this.active = null;
        this.clock.clear(current.timer);
        port.onmessage = port.onerror = port.onmessageerror = null;
        try { port.terminate(); } catch { /* result remains valid */ }
        resolve(result);
      };
      this.active = current;
      try {
        port.onmessage = event => {
          if (this.active !== current) return;
          const decision = accept(event.data, id);
          if (!decision) return;
          if ("reason" in decision) current.fallback(decision.reason);
          else finish(decision.result);
        };
        port.onerror = () => current.fallback("error");
        port.onmessageerror = () => current.fallback("error");
        current.timer = this.clock.set(() => current.fallback("timeout"), this.timeoutMs);
        if (this.active === current) port.postMessage(request(id));
        else this.clock.clear(current.timer);
      } catch { current.fallback("error"); }
    });
  }
}
export function createBrowserSafetyClient(): SafetyWorkerClient {
  return new SafetyWorkerClient(() => typeof Worker === "undefined" ? null :
    new Worker(new URL("./ai-safety.worker.ts", import.meta.url), { type: "module" }));
}
