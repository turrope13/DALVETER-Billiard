export type PotPop = { id: number; x: number; z: number; life: number };

export function spawnPop(id: number, x: number, z: number): PotPop {
  return { id, x, z, life: 1 };
}

export function tickPops(pops: readonly PotPop[], dt: number): PotPop[] {
  const decay = dt * 0.8;
  const next: PotPop[] = [];
  for (const pop of pops) {
    const life = pop.life - decay;
    if (life > 0) {
      next.push({ id: pop.id, x: pop.x, z: pop.z, life });
    }
  }
  return next;
}
