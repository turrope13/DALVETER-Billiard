import type { Ball } from "./physics";
import type { Phase } from "./store.ts";

export function canReplayFrom(phase: Phase | "stroke", turn: "you" | "rival"): boolean {
  return phase === "aim" && turn === "you";
}

export type ReplaySample = { id: number; x: number; z: number; potted: boolean };
export type ReplayTape = ReplaySample[][];

const MAX_FRAMES = 200;

export function capture(balls: readonly Ball[]): ReplaySample[] {
  return balls.map((ball) => ({
    id: ball.id,
    x: ball.x,
    z: ball.z,
    potted: ball.potted,
  }));
}

export function pushSample(tape: ReplayTape, balls: readonly Ball[], minStep = 0.03): void {
  if (tape.length === 0) {
    tape.push(capture(balls));
    return;
  }
  if (tape.length >= MAX_FRAMES) return;

  const last = tape[tape.length - 1]!;
  const next = capture(balls);
  const changed = next.some((sample) => {
    const prev = last.find((frame) => frame.id === sample.id);
    if (!prev || prev.potted !== sample.potted) return true;
    const dx = sample.x - prev.x;
    const dz = sample.z - prev.z;
    return dx * dx + dz * dz > minStep * minStep;
  });
  if (!changed) return;
  tape.push(next);
}

export function frameAt(tape: ReplayTape, t: number): ReplaySample[] | null {
  const count = tape.length;
  if (count === 0) return null;
  const last = count - 1;
  const index = Math.min(last, Math.max(0, Math.round(t * last)));
  return tape[index] ?? null;
}

export function frameLerp(tape: ReplayTape, t: number): ReplaySample[] | null {
  const count = tape.length;
  if (count === 0) return null;

  const last = count - 1;
  const pos = Math.min(last, Math.max(0, t * last));
  const i0 = Math.floor(pos);
  const i1 = Math.min(last, Math.ceil(pos));
  const alpha = i1 === i0 ? 0 : pos - i0;
  const left = tape[i0]!;
  const right = tape[i1]!;
  const rightById = new Map(right.map((sample) => [sample.id, sample]));

  return left.map((sample) => {
    const next = rightById.get(sample.id) ?? sample;
    return {
      id: sample.id,
      x: sample.x + (next.x - sample.x) * alpha,
      z: sample.z + (next.z - sample.z) * alpha,
      potted: sample.potted || next.potted,
    };
  });
}
