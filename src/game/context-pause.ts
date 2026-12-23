export type GraphicsState = "running" | "lost" | "restore-ready";
export type GameplayPhase = "attract" | "aim" | "shot" | "hand" | "ai" | "over" | "stroke" | "pass" | "replay";

/** No transition recreates the game. A native restore is not a user resume. */
export class GraphicsPause {
  state: GraphicsState = "running";
  get running(): boolean { return this.state === "running"; }
  lost(): boolean {
    const invalidate = this.running;
    this.state = "lost";
    return invalidate;
  }
  nativeRestored(): boolean {
    if (this.state !== "lost") return false;
    this.state = "restore-ready";
    return true;
  }
  resume(): boolean {
    if (this.state !== "restore-ready") return false;
    this.state = "running";
    return true;
  }
}

export function pauseDecision(phase: GameplayPhase, strokeFromYou: boolean) {
  return {
    phase: phase === "stroke" ? strokeFromYou ? "aim" as const : "ai" as const : phase,
    discardStroke: phase === "stroke",
    cancelRival: phase === "ai" || (phase === "stroke" && !strokeFromYou),
  };
}


// Make every retained action reference inert after its installation has been revoked.
export function guardControls<T extends Record<string, (...args: never[]) => void>>(controls: T, isCurrent: () => boolean): T {
  return Object.fromEntries(Object.entries(controls).map(([name, fn]) =>
    [name, (...args: never[]) => { if (isCurrent()) fn(...args); }])) as T;
}
