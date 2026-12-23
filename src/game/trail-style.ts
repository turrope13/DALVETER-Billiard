/** Trail sample count from ball speed in m/s. */
export function trailSteps(speed: number): number {
  if (speed < 1) return 6;
  if (speed < 3) return 10;
  return 14;
}

/** Cue ball (id 0) is brighter; object balls share one opacity. */
export function trailOpacity(id: number): number {
  return id === 0 ? 0.9 : 0.62;
}
