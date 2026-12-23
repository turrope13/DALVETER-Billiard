export const HINT_COST = 20;

export function buyHint(coins: number): { ok: boolean; coins: number } {
  if (coins >= HINT_COST) {
    return { ok: true, coins: coins - HINT_COST };
  }
  return { ok: false, coins };
}

export function hintLine(ok: boolean): string {
  return ok ? "Подсказка показана" : "Нужно 20 очков";
}
