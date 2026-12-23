export type MatchStats = { shots: number; pots: number; fouls: number };

export function emptyStats(): MatchStats {
  return { shots: 0, pots: 0, fouls: 0 };
}

export function noteShot(s: MatchStats, pots: number, foul: boolean): MatchStats {
  return {
    shots: s.shots + 1,
    pots: s.pots + pots,
    fouls: s.fouls + (foul ? 1 : 0),
  };
}
