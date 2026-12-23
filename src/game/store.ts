import { create } from "zustand";

export type CueId = "ash" | "brass" | "ebony" | "ivory";
export type FeltId = "club" | "tournament" | "burgundy" | "midnight";
export type GroupName = "solids" | "stripes" | null;
export type Phase = "attract" | "aim" | "shot" | "hand" | "ai" | "over" | "pass" | "replay";
export type CameraMode = "over" | "eye";
export type TableMode = "eight" | "nine" | "practice" | "daily" | "hotseat";
export type ClubLevel = "soft" | "club" | "sharp";

export const CUES: { id: CueId; name: string; price: number; note: string }[] = [
  { id: "ash", name: "Ясень дома", price: 0, note: "Чуть мажет на ударе" },
  { id: "brass", name: "Латунь", price: 420, note: "Сильнее крутит винт" },
  { id: "ebony", name: "Эбен", price: 980, note: "Максимум винта, почти без мази" },
  { id: "ivory", name: "Слоновая склейка", price: 1700, note: "Ровнее всех и чуть сильнее" },
];

export const FELTS: { id: FeltId; name: string; price: number; color: string }[] = [
  { id: "club", name: "Клубное сукно", price: 0, color: "#0c6a45" },
  { id: "tournament", name: "Турнирная синь", price: 540, color: "#0d4f86" },
  { id: "burgundy", name: "Бордо", price: 760, color: "#722433" },
  { id: "midnight", name: "Полночь", price: 1280, color: "#143e38" },
];

export const STAKE = 80;

type Persisted = {
  coins: number;
  cue: CueId;
  felt: FeltId;
  ownedCues: CueId[];
  ownedFelts: FeltId[];
  volume: number;
  shake: boolean;
  haptic: boolean;
  camera: CameraMode;
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  lastDaily: string;
  lastChalk: number;
  difficulty: ClubLevel;
  callPocket: boolean;
  dailyBest: number;
};

const KEY = "dalveter-billiard-v1";

function counter(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}
function addCounter(value: number, delta: number): number {
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, value + delta));
}
function day(value: unknown): string | undefined {
  if (value === "") return value;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : undefined;
}
function owned<T extends string>(value: unknown, base: T, catalog: readonly { id: T }[]): T[] {
  const valid = Array.isArray(value) ? value.filter((id): id is T => typeof id === "string" && catalog.some(item => item.id === id)) : [];
  return [...new Set([base, ...valid])];
}
/** Decode the existing v1 schema field by field; malformed fields do not erase valid progress. */
function decode(raw: string | null): Partial<Persisted> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const data = parsed as Record<string, unknown>;
    const ownedCues = owned<CueId>(data.ownedCues, "ash", CUES);
    const ownedFelts = owned<FeltId>(data.ownedFelts, "club", FELTS);
    return {
      coins: counter(data.coins), ownedCues, ownedFelts,
      cue: ownedCues.includes(data.cue as CueId) ? data.cue as CueId : "ash",
      felt: ownedFelts.includes(data.felt as FeltId) ? data.felt as FeltId : "club",
      volume: typeof data.volume === "number" && Number.isFinite(data.volume) && data.volume >= 0 && data.volume <= 1 ? data.volume : undefined,
      shake: typeof data.shake === "boolean" ? data.shake : undefined,
      haptic: typeof data.haptic === "boolean" ? data.haptic : undefined,
      camera: data.camera === "eye" || data.camera === "over" ? data.camera : undefined,
      wins: counter(data.wins), losses: counter(data.losses), streak: counter(data.streak), bestStreak: counter(data.bestStreak),
      lastDaily: day(data.lastDaily), lastChalk: counter(data.lastChalk),
      difficulty: data.difficulty === "soft" || data.difficulty === "club" || data.difficulty === "sharp" ? data.difficulty : undefined,
      callPocket: typeof data.callPocket === "boolean" ? data.callPocket : undefined,
      dailyBest: counter(data.dailyBest),
    };
  } catch { return {}; }
}
function load(): { saved: Partial<Persisted>; storage: Storage | null } {
  if (typeof window === "undefined") return { saved: {}, storage: null };
  try {
    const storage = localStorage;
    return { saved: decode(storage.getItem(KEY)), storage };
  } catch {
    // Never overwrite a save that was unreadable at the beginning of this session.
    return { saved: {}, storage: null };
  }
}
const initial = load();
const saved = initial.saved;

type State = Persisted & {
  storageStatus: "ready" | "session-only" | "write-failed";
  screen: "menu" | "shop" | "howto" | "table";
  stakeOn: boolean;
  hud: string;
  sub: string;
  foulNotice: string | null;
  turn: "you" | "rival";
  phase: Phase;
  yourGroup: GroupName;
  mode: TableMode | null;
  down: number[];
  result: null | { win: boolean; title: string; detail: string; delta: number };
  comebackUsed: boolean;
  patch: (p: Partial<State>) => void;
  buyCue: (id: CueId) => boolean;
  buyFelt: (id: FeltId) => boolean;
  equipCue: (id: CueId) => void;
  equipFelt: (id: FeltId) => void;
  claimDaily: () => boolean;
  claimChalk: () => boolean;
  applyResult: (win: boolean, delta: number, detail: string) => void;
  toggleStake: () => void;
  setVolume: (volume: number) => void;
  setShake: (shake: boolean) => void;
  setHaptic: (haptic: boolean) => void;
  setCamera: (camera: CameraMode) => void;
  setDifficulty: (difficulty: ClubLevel) => void;
  setCallPocket: (callPocket: boolean) => void;
  grantCoins: (n: number) => void;
  setDailyBest: (shots: number) => void;
};

function persist(s: State) {
  if (!initial.storage) return;
  const data: Persisted = {
    coins: s.coins,
    cue: s.cue,
    felt: s.felt,
    ownedCues: s.ownedCues,
    ownedFelts: s.ownedFelts,
    volume: s.volume,
    shake: s.shake,
    haptic: s.haptic,
    camera: s.camera,
    wins: s.wins,
    losses: s.losses,
    streak: s.streak,
    bestStreak: s.bestStreak,
    lastDaily: s.lastDaily,
    lastChalk: s.lastChalk,
    difficulty: s.difficulty === "soft" || s.difficulty === "sharp" ? s.difficulty : "club",
    callPocket: s.callPocket,
    dailyBest: s.dailyBest,
  };
  let status: State["storageStatus"] = "ready";
  try { initial.storage.setItem(KEY, JSON.stringify(data)); }
  catch { status = "write-failed"; }
  if (useGame.getState().storageStatus !== status) useGame.setState({ storageStatus: status });
}

export const useGame = create<State>((set, get) => ({
  coins: saved.coins ?? 260,
  cue: saved.cue ?? "ash",
  felt: saved.felt ?? "club",
  ownedCues: saved.ownedCues ?? ["ash"],
  ownedFelts: saved.ownedFelts ?? ["club"],
  volume: saved.volume ?? 0.75,
  shake: saved.shake ?? true,
  haptic: saved.haptic ?? true,
  camera: saved.camera === "eye" ? "eye" : "over",
  wins: saved.wins ?? 0,
  losses: saved.losses ?? 0,
  streak: saved.streak ?? 0,
  bestStreak: saved.bestStreak ?? 0,
  lastDaily: saved.lastDaily ?? "",
  lastChalk: saved.lastChalk ?? 0,
  difficulty: saved.difficulty === "soft" || saved.difficulty === "sharp" ? saved.difficulty : "club",
  callPocket: saved.callPocket ?? false,
  dailyBest: saved.dailyBest ?? 0,
  storageStatus: initial.storage ? "ready" : "session-only",
  screen: "menu",
  stakeOn: false,
  hud: "DALVETER",
  sub: "Потяните силу вниз",
  foulNotice: null,
  turn: "you",
  phase: "attract",
  yourGroup: null,
  mode: null,
  down: [],
  result: null,
  comebackUsed: false,
  patch: (p) => set(p),
  buyCue: (id) => {
    const s = get();
    if (s.ownedCues.includes(id)) {
      set({ cue: id });
      persist({ ...s, cue: id });
      return true;
    }
    const item = CUES.find((c) => c.id === id);
    if (!item || s.coins < item.price) return false;
    const ownedCues = [...s.ownedCues, id];
    const coins = s.coins - item.price;
    set({ ownedCues, coins, cue: id });
    persist({ ...get() });
    return true;
  },
  buyFelt: (id) => {
    const s = get();
    if (s.ownedFelts.includes(id)) {
      set({ felt: id });
      persist({ ...get() });
      return true;
    }
    const item = FELTS.find((c) => c.id === id);
    if (!item || s.coins < item.price) return false;
    const ownedFelts = [...s.ownedFelts, id];
    const coins = s.coins - item.price;
    set({ ownedFelts, coins, felt: id });
    persist({ ...get() });
    return true;
  },
  equipCue: (id) => {
    if (!get().ownedCues.includes(id)) return;
    set({ cue: id });
    persist(get());
  },
  equipFelt: (id) => {
    if (!get().ownedFelts.includes(id)) return;
    set({ felt: id });
    persist(get());
  },
  claimDaily: () => {
    const today = new Date().toISOString().slice(0, 10);
    if (get().lastDaily === today) return false;
    const coins = addCounter(get().coins, 150);
    set({ coins, lastDaily: today });
    persist(get());
    return true;
  },
  claimChalk: () => {
    const now = Date.now();
    if (now - get().lastChalk < 60_000) return false;
    const coins = addCounter(get().coins, 40);
    set({ coins, lastChalk: now });
    persist(get());
    return true;
  },
  applyResult: (win, delta, detail) => {
    const s = get();
    const coins = addCounter(s.coins, delta);
    const wins = addCounter(s.wins, win ? 1 : 0);
    const losses = addCounter(s.losses, win ? 0 : 1);
    const streak = win ? addCounter(s.streak, 1) : 0;
    const bestStreak = Math.max(s.bestStreak, streak);
    set({
      coins,
      wins,
      losses,
      streak,
      bestStreak,
      result: {
        win,
        title: win ? "Партия ваша" : "Стол за соперником",
        detail,
        delta,
      },
      comebackUsed: false,
      phase: "over",
      hud: win ? "Победа" : "Поражение",
      sub: detail,
      foulNotice: null,
    });
    persist(get());
  },
  toggleStake: () => {
    const s = get();
    if (!s.stakeOn && s.coins < STAKE) return;
    set({ stakeOn: !s.stakeOn });
  },
  setVolume: (volume: number) => {
    set({ volume });
    persist(get());
  },
  setShake: (shake: boolean) => {
    set({ shake });
    persist(get());
  },
  setHaptic: (haptic: boolean) => {
    set({ haptic });
    persist(get());
  },
  setCamera: (camera: CameraMode) => {
    set({ camera });
    persist(get());
  },
  setDifficulty: (difficulty) => {
    set({ difficulty });
    persist(get());
  },
  setCallPocket: (callPocket) => {
    set({ callPocket });
    persist(get());
  },
  grantCoins: (n) => {
    const coins = addCounter(get().coins, n);
    set({ coins });
    persist(get());
  },
  setDailyBest: (shots) => {
    set({ dailyBest: shots });
    persist(get());
  },
}));

export type TableApi = {
  startEight: () => void;
  startNine: () => void;
  startPractice: () => void;
  startDaily: () => void;
  startHotseat: () => void;
  backToMenu: () => void;
  nudge: (dir: number) => void;
  setSpin: (side: number, follow: number) => void;
  setPower: (power: number) => void;
  releaseShot: () => void;
  rerack: () => void;
  undo: () => void;
  replay: () => void;
  hint: () => void;
  ready: () => void;
  comeback: () => void;
};

export const tableApi: { current: TableApi | null } = { current: null };
