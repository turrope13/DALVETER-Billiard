type Kind = "cue" | "pocket" | "foul" | "win" | "lose";

const patterns: Record<Kind, number | number[]> = {
  cue: 16,
  pocket: 22,
  foul: [14, 40, 18],
  win: [20, 30, 20],
  lose: 30,
};

export function patternFor(kind: Kind): number | number[] {
  return patterns[kind];
}

export function buzz(kind: Kind, enabled: boolean): void {
  if (!enabled || typeof navigator === "undefined" || !navigator.vibrate) return;
  try {
    navigator.vibrate(patternFor(kind));
  } catch {
    /* some webviews throw */
  }
}
