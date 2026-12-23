export type ClubLevel = "soft" | "club" | "sharp";

type ShotPlan = {
  angle: number;
  power: number;
  place: { x: number; z: number } | null;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function shapeShot(
  plan: ShotPlan,
  level: ClubLevel,
  rng: () => number = Math.random,
): ShotPlan {
  if (level === "club") {
    return { ...plan };
  }
  if (level === "soft") {
    return {
      angle: plan.angle + (rng() - 0.5) * 0.18,
      power: clamp(plan.power * 0.7, 0.18, 0.62),
      place: plan.place,
    };
  }
  return {
    angle: plan.angle + (rng() - 0.5) * 0.012,
    power: clamp(plan.power * 1.06, 0.2, 0.9),
    place: plan.place,
  };
}
