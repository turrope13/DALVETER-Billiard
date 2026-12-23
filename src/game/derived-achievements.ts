import type { ProfileV1 } from "./profile-codec.ts";

/** Cosmetic, local observations of the current V1 profile.
 * No reward, durable unlock, match log, mode/date inference, or store dependency.
 */
export type ProgressionSnapshot = Pick<ProfileV1,
  "wins" | "losses" | "streak" | "bestStreak" | "dailyBest" | "ownedCues" | "cue" | "ownedFelts" | "felt">;

export type ProgressionMetrics = Readonly<{
  wins: number | null;
  losses: number | null;
  /** Exact decimal text: two individually safe counters can sum above MAX_SAFE_INTEGER. */
  recordedResults: string | null;
  /** 0..1000 (one decimal place of %); null when no results or evidence invalid. */
  winRateTenths: number | null;
  streak: number | null;
  bestStreak: number | null;
  /** 0 = no record; null = invalid evidence. Lower positive number is better. */
  dailyBest: number | null;
  cues: number | null;
  felts: number | null;
}>;

type CountMetric = "results" | "wins" | "bestStreak" | "dailyRecord" | "cues" | "felts";
type Criterion = Readonly<{ kind: "at-least"; metric: CountMetric; target: number }>
  | Readonly<{ kind: "at-most"; metric: "dailyBest"; target: number }>;

// Frozen V1 catalog IDs. Do not query the live shop (that would import the store).
const V1_CUES = ["ash", "brass", "ebony", "ivory"] as const satisfies readonly ProfileV1["ownedCues"][number][];
const V1_FELTS = ["club", "tournament", "burgundy", "midnight"] as const satisfies readonly ProfileV1["ownedFelts"][number][];

const CATALOG = [
  { id: "recorded-results-5", title: "Знакомство с клубом", detail: "5 записанных результатов", criterion: { kind: "at-least", metric: "results", target: 5 } },
  { id: "recorded-results-25", title: "Постоянный игрок", detail: "25 записанных результатов", criterion: { kind: "at-least", metric: "results", target: 25 } },
  { id: "recorded-win-1", title: "Первая победа", detail: "1 победа в профиле", criterion: { kind: "at-least", metric: "wins", target: 1 } },
  { id: "recorded-wins-10", title: "Десятка побед", detail: "10 побед в профиле", criterion: { kind: "at-least", metric: "wins", target: 10 } },
  { id: "recorded-wins-50", title: "Полсотни побед", detail: "50 побед в профиле", criterion: { kind: "at-least", metric: "wins", target: 50 } },
  { id: "best-streak-3", title: "Три подряд", detail: "Лучшая записанная серия — от 3 побед", criterion: { kind: "at-least", metric: "bestStreak", target: 3 } },
  { id: "best-streak-5", title: "Пять подряд", detail: "Лучшая записанная серия — от 5 побед", criterion: { kind: "at-least", metric: "bestStreak", target: 5 } },
  { id: "daily-record", title: "Стол дня", detail: "Есть запись личного рекорда", criterion: { kind: "at-least", metric: "dailyRecord", target: 1 } },
  { id: "daily-record-ten", title: "Точный расчёт", detail: "Личный рекорд стола дня — 10 ударов или меньше", criterion: { kind: "at-most", metric: "dailyBest", target: 10 } },
  { id: "first-cue-collection", title: "Второй кий", detail: "В коллекции киёв не меньше двух", criterion: { kind: "at-least", metric: "cues", target: 2 } },
  { id: "full-cue-collection", title: "Коллекция киёв", detail: "Все 4 кия из каталога профиля", criterion: { kind: "at-least", metric: "cues", target: 4 } },
  { id: "first-felt-collection", title: "Новое сукно", detail: "В коллекции не меньше двух видов сукна", criterion: { kind: "at-least", metric: "felts", target: 2 } },
  { id: "full-felt-collection", title: "Коллекция сукна", detail: "Все 4 вида сукна из каталога профиля", criterion: { kind: "at-least", metric: "felts", target: 4 } },
] as const satisfies readonly { id: string; title: string; detail: string; criterion: Criterion }[];

export type DerivedAchievementId = typeof CATALOG[number]["id"];
export type AchievementState = "earned" | "pending" | "unavailable";
export type AchievementProgress = Readonly<{
  kind: Criterion["kind"];
  /** Counts are capped at target. Daily at-most uses the positive best score, not a percent. */
  current: number | null;
  target: number;
}>;
export type DerivedAchievement = Readonly<{
  id: DerivedAchievementId;
  title: string;
  detail: string;
  state: AchievementState;
  progress: AchievementProgress;
}>;
export type ProgressionView = Readonly<{
  metrics: ProgressionMetrics;
  achievements: readonly DerivedAchievement[];
  earnedCount: number;
  unavailableCount: number;
}>;

// Read own data properties, not inherited values or accessors. Display should not
// coerce strings, run accessors or normalize malformed arrays into credible facts.
function ownData(value: unknown, key: PropertyKey): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && "value" in descriptor ? descriptor.value : undefined;
  } catch { return undefined; }
}
function record(input: unknown): object | null {
  if (typeof input !== "object" || input === null) return null;
  try {
    const proto = Object.getPrototypeOf(input);
    return !Array.isArray(input) && (proto === Object.prototype || proto === null) ? input : null;
  } catch { return null; }
}
function counter(input: unknown): number | null {
  // JSON may contain -0; display the same zero without modifying the source.
  return typeof input === "number" && Number.isSafeInteger(input) && input >= 0 ? (input === 0 ? 0 : input) : null;
}
function inventoryCount(input: unknown, equipped: unknown, base: string, ids: readonly string[]): number | null {
  try {
    if (!Array.isArray(input)) return null;
    const length = ownData(input, "length");
    if (typeof length !== "number" || !Number.isSafeInteger(length) || length < 1 || length > ids.length) return null;
    const seen = new Set<string>();
    for (let i = 0; i < length; i++) {
      const id = ownData(input, i);
      if (typeof id !== "string" || seen.has(id) || !ids.includes(id)) return null;
      seen.add(id);
    }
    return seen.has(base) && typeof equipped === "string" && seen.has(equipped) ? seen.size : null;
  } catch { return null; }
}

/** Some V1 files contain individually valid counters but incompatible streak evidence.
 * L losses split wins into L earlier runs and one trailing run of known length.
 * Earlier runs have size <= best; if trailing < best, one earlier run must reach best.
 */
function compatibleStreaks(wins: number | null, losses: number | null, streak: number | null, best: number | null): boolean {
  if (wins === null || losses === null || streak === null || best === null || streak > best || best > wins) return false;
  const priorWins = BigInt(wins) - BigInt(streak);
  if (losses === 0) return priorWins === 0n && streak === best;
  return priorWins <= BigInt(losses) * BigInt(best) &&
    (streak === best || priorWins >= BigInt(best));
}

/** Read-only observation of local counters. Invalid evidence is unavailable, not zero.
 * Imported data remains local self-reported data, not proof of an anti-cheat result.
 */
export function deriveProgression(input: unknown): ProgressionView {
  const snapshot = record(input);
  const wins = counter(ownData(snapshot, "wins"));
  const losses = counter(ownData(snapshot, "losses"));
  const current = counter(ownData(snapshot, "streak"));
  const best = counter(ownData(snapshot, "bestStreak"));
  const dailyBest = counter(ownData(snapshot, "dailyBest"));
  const cues = inventoryCount(ownData(snapshot, "ownedCues"), ownData(snapshot, "cue"), "ash", V1_CUES);
  const felts = inventoryCount(ownData(snapshot, "ownedFelts"), ownData(snapshot, "felt"), "club", V1_FELTS);
  const total = wins === null || losses === null ? null : BigInt(wins) + BigInt(losses);
  const streakOK = compatibleStreaks(wins, losses, current, best);
  const metrics: ProgressionMetrics = {
    wins, losses, recordedResults: total?.toString() ?? null,
    winRateTenths: wins === null || total === null || total === 0n ? null
      : Number((BigInt(wins) * 1000n + total / 2n) / total),
    streak: streakOK ? current : null, bestStreak: streakOK ? best : null,
    dailyBest, cues, felts,
  };
  const counts: Record<CountMetric, number | bigint | null> = {
    results: total, wins, bestStreak: metrics.bestStreak,
    dailyRecord: dailyBest === null ? null : dailyBest > 0 ? 1 : 0, cues, felts,
  };
  const achievements: DerivedAchievement[] = CATALOG.map(({ id, title, detail, criterion }) => {
    const { kind, target } = criterion;
    let state: AchievementState;
    let shown: number | null;
    if (kind === "at-most") {
      shown = dailyBest === 0 ? null : dailyBest;
      state = dailyBest === null ? "unavailable" : dailyBest > 0 && dailyBest <= target ? "earned" : "pending";
    } else {
      const value = counts[criterion.metric];
      if (value === null) {
        shown = null;
        state = "unavailable";
      } else {
        const capped = typeof value === "bigint" ? Number(value >= BigInt(target) ? BigInt(target) : value)
          : Math.min(value, target);
        shown = capped;
        state = capped === target ? "earned" : "pending";
      }
    }
    return { id, title, detail, state, progress: { kind, current: shown, target } };
  });
  return { metrics, achievements, earnedCount: achievements.filter(a => a.state === "earned").length,
    unavailableCount: achievements.filter(a => a.state === "unavailable").length };
}
