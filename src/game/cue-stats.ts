export type CueId = "ash" | "brass" | "ebony" | "ivory";

export const CUE_PLAY = {
  ash: { english: 1, power: 1, miss: 0.016 },
  brass: { english: 1.22, power: 1.03, miss: 0.01 },
  ebony: { english: 1.45, power: 0.97, miss: 0.005 },
  ivory: { english: 1.08, power: 1.08, miss: 0.002 },
} as const;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function applyCue(
  shot: { angle: number; power: number; spin: number; follow: number },
  cue: CueId,
  rng: () => number = Math.random,
): { angle: number; power: number; spin: number; follow: number } {
  const play = CUE_PLAY[cue];
  return {
    angle: shot.angle + (rng() - 0.5) * play.miss * 2,
    power: clamp(shot.power * play.power, 0, 1),
    spin: clamp(shot.spin * play.english, -1, 1),
    follow: clamp(shot.follow * play.english, -1, 1),
  };
}
