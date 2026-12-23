export type Quality = "low" | "high";

export function qualityFor(width: number, cores: number): Quality {
  if (width < 500 || (cores > 0 && cores < 6)) return "low";
  return "high";
}

export function pixelRatioCap(q: Quality, dpr: number): number {
  return Math.min(dpr, q === "low" ? 1.25 : 1.75);
}

export function shadowMapSize(q: Quality): number {
  return q === "low" ? 512 : 1024;
}
