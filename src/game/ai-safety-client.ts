import type { Ball } from "./physics.ts";
import type { ClubLevel } from "./difficulty.ts";
import type { PlannedShot } from "./ai.ts";
import { matchingReply, type SafetyRequest } from "./ai-safety-protocol.ts";

type WorkerPort = Pick<Worker, "postMessage" | "terminate" | "onmessage" | "onmessageerror" | "onerror">;
type WorkerFactory = () => WorkerPort | null;
type Timers = { set(fn: () => void, ms: number): unknown; clear(id: unknown): void };
const timers: Timers = { set: (fn, ms) => globalThis.setTimeout(fn, ms), clear: id => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>) };
const copyPlan = (plan: PlannedShot): PlannedShot => ({ ...plan, place: plan.place && { ...plan.place } });
type FallbackReason = "unavailable" | "error" | "cancelled" | "timeout" | "exhausted" | "budget" | "not-ready";
export type WorkerResolution =
  | { requestId: number; source: "safety"; plan: PlannedShot; attempts: number; ticks: number }
  | { requestId: number; source: "fallback"; plan: PlannedShot; reason: FallbackReason };
type Active = {
  id: number; worker: WorkerPort; timer: unknown; fallback: PlannedShot;
  resolve: (value: WorkerResolution) => void;
};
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
    const active = this.active;
    if (active) this.fallback(active, "cancelled");
  }
  search(balls: readonly Ball[], level: ClubLevel, fallback: PlannedShot): Promise<WorkerResolution> {
    const id = ++this.sequence;
    const previous = this.active;
    if (previous) this.fallback(previous, "cancelled");
    const savedFallback = copyPlan(fallback);
    let worker: WorkerPort | null = null;
    try { worker = this.factory(); } catch { /* worker unsupported or blocked */ }
    if (!worker) return Promise.resolve({ requestId: id, source: "fallback", plan: savedFallback, reason: "unavailable" });
    return new Promise(resolve => {
      const current: Active = { id, worker, timer: undefined, fallback: savedFallback, resolve };
      this.active = current;
      try {
        worker.onmessage = event => {
          if (this.active !== current) return;
          const reply = matchingReply(event.data, id);
          if (!reply) return;
          if (reply === "malformed" || reply.type === "error") { this.fallback(current, "error"); return; }
          const result = reply.result;
          if (result.status !== "found") { this.fallback(current, result.status); return; }
          this.finish(current, { requestId: id, source: "safety", plan: result.plan, attempts: result.attempts, ticks: result.ticks });
        };
        worker.onerror = () => this.fallback(current, "error");
        worker.onmessageerror = () => this.fallback(current, "error");
        current.timer = this.clock.set(() => this.fallback(current, "timeout"), this.timeoutMs);
        const request: SafetyRequest = { type: "search", id, balls: balls.map(ball => ({ ...ball })), level };
        worker.postMessage(request);
      } catch { this.fallback(current, "error"); }
    });
  }
  private fallback(active: Active, reason: FallbackReason): void {
    this.finish(active, { requestId: active.id, source: "fallback", plan: active.fallback, reason });
  }
  private finish(active: Active, result: WorkerResolution): void {
    if (this.active !== active) return;
    this.active = null;
    this.clock.clear(active.timer);
    active.worker.onmessage = active.worker.onerror = active.worker.onmessageerror = null;
    try { active.worker.terminate(); } catch { /* result remains valid */ }
    active.resolve(result);
  }
}
export function createBrowserSafetyClient(): SafetyWorkerClient {
  return new SafetyWorkerClient(() => typeof Worker === "undefined" ? null :
    new Worker(new URL("./ai-safety.worker.ts", import.meta.url), { type: "module" }));
}
