function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Side across the cue ball, follow along the shot. Positive follow is toward the tip (negative z). */
export function spinOffset(side: number, follow: number): { x: number; z: number } {
  const s = clamp(side, -1, 1);
  const f = clamp(follow, -1, 1);
  // +0 drops the signed zero from negating a zero follow.
  return { x: s * 0.012, z: -f * 0.012 + 0 };
}
