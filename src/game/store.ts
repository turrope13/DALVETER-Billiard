import type { MenuQuality } from "./menu-quality";
import { create } from "zustand";
import { decodeProfile, encodeProfile, parseKnownLegacyStorage, hasUnrecognizedLegacyEnum, MAX_PROFILE_BYTES, ProfileCodecError, type DecodedProfile, type ProfileV1 } from "./profile-codec.ts";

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

type Persisted = ProfileV1;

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
function decode(data: Record<string, unknown>): Partial<Persisted> {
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
}
function load(): { saved: Partial<Persisted>; storage: Storage | null; raw: string | null; protected: boolean } {
  if (typeof window === "undefined") return { saved: {}, storage: null, raw: null, protected: false };
  try {
    const storage = localStorage;
    const raw = storage.getItem(KEY);
    if (raw === null) return { saved: {}, storage, raw, protected: false };
    try {
      const data = parseKnownLegacyStorage(raw);
      // Salvage known gameplay fields even when opaque enum strings preclude
      // safely authorizing writes. Initial raw remains the recovery source.
      return { saved: decode(data), storage, raw, protected: hasUnrecognizedLegacyEnum(data) };
    } catch {
      // Preserve the exact observed bytes of an ambiguous/unknown record.
      // No automatic migration or write authority in this session.
      return { saved: {}, storage, raw, protected: true };
    }
  } catch {
    // Never overwrite a save that was unreadable at the beginning of this session.
    return { saved: {}, storage: null, raw: null, protected: false };
  }
}
const initial = load();
const saved = initial.saved;
let lastKnownRaw = initial.raw;
let observedStorageConflict = false;
// A tab that has observed another writer must reload, never silently merge or retry stale memory.
function stillOwnsSnapshot(raw: string | null): boolean {
  if (raw !== lastKnownRaw) observedStorageConflict = true;
  return !observedStorageConflict;
}

type State = Persisted & {
  /** Transient, not part of Persisted, profile import/export or cross-tab state. */
  menuQuality: MenuQuality;
  graphicsPaused: boolean;
  storageStatus: "ready" | "session-only" | "write-failed" | "conflict" | "protected";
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

function profileSnapshot(s: State): Persisted {
  return {
    coins: s.coins,
    cue: s.cue,
    felt: s.felt,
    ownedCues: [...s.ownedCues],
    ownedFelts: [...s.ownedFelts],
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
}
function persist(s: State) {
  if (!initial.storage || initial.protected) return;
  let status: State["storageStatus"] = "ready";
  try {
    if (observedStorageConflict || !stillOwnsSnapshot(initial.storage.getItem(KEY))) {
      status = "conflict";
    } else {
      // As for import, this rejects observed changes; localStorage has no atomic cross-tab CAS.
      const raw = JSON.stringify(profileSnapshot(s));
      // An unchanged autosave must not replace another tab's later mutation.
      if (raw !== lastKnownRaw) {
        initial.storage.setItem(KEY, raw);
        lastKnownRaw = raw;
      }
    }
  }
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
  menuQuality: "standard",
  graphicsPaused: false,
  storageStatus: initial.protected ? "protected" : initial.storage ? "ready" : "session-only",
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
      persist(get());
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

/**
 * A genuine other-document change is evidence of lost exclusive ownership, even if
 * the key now has identical bytes (ABA) or our own last write came after the other
 * document's write. Keep the memory branch exportable and stop subsequent writes.
 * Storage events may be delayed or missed while suspended. This is observation,
 * not mutual exclusion or an atomic compare-and-swap around localStorage.
 */
if (initial.storage && !initial.protected && typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", event => {
    if (!event.isTrusted || event.storageArea !== initial.storage) return;
    if (event.key === null) {
      // clear() is relevant if this session had a known profile. No profile
      // existed for a fresh empty session; a separate key event would observe creation.
      if (lastKnownRaw === null) return;
    } else if (event.key !== KEY || event.oldValue === event.newValue) return;
    observedStorageConflict = true;
    if (useGame.getState().storageStatus !== "conflict") useGame.setState({ storageStatus: "conflict" });
  });
}

/** Snapshot the current in-memory profile, even if persistence is unavailable. */
export function exportProfileBytes(): Uint8Array {
  return encodeProfile(profileSnapshot(useGame.getState()), Date.now());
}
/** Preserve an exact captured startup string, even isolated UTF-16
 * surrogates, inside a distinct JSON recovery envelope. This file is NOT a
 * valid profile import; no storage read, migration, or write occurs. Limit the
 * explicit download allocation without truncating the protected source. */
export function exportProtectedRawSnapshot(): {ok:true;bytes:Uint8Array}|{ok:false;reason:"not-protected"|"too-large"} {
  if (!initial.protected || initial.raw === null) return {ok:false,reason:"not-protected"};
  if (initial.raw.length > 64 * 1024) return {ok:false,reason:"too-large"};
  const bytes = new TextEncoder().encode(JSON.stringify({format:"dalveter-billiard-raw-recovery",version:1,raw:initial.raw},null,2)+"\n");
  return {ok:true,bytes};
}
export type SavedProfileExport =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "missing" | "storage-unavailable" }
  | { ok: false; reason: "invalid-profile"; code: ProfileCodecError["code"] };

/** Read the persisted branch once, explicitly, for a separate portable backup.
 * Does not acknowledge ownership, change either branch, or replace the session.
 * The other document may write again after this point-in-time read.
 */
export function exportSavedProfileBytes(): SavedProfileExport {
  if (!initial.storage) return { ok: false, reason: "storage-unavailable" };
  let raw: string | null;
  try { raw = initial.storage.getItem(KEY); }
  catch { return { ok: false, reason: "storage-unavailable" }; }
  if (raw === null) return { ok: false, reason: "missing" };
  // UTF-16 code units never exceed the eventual UTF-8 bytes for valid text.
  // Bound allocation before encoding; decodeProfile independently bounds actual bytes.
  if (!raw.length || raw.length > MAX_PROFILE_BYTES) return { ok: false, reason: "invalid-profile", code: "size" };
  try {
    const bytes = new TextEncoder().encode(raw);
    if (bytes.byteLength > MAX_PROFILE_BYTES) return { ok: false, reason: "invalid-profile", code: "size" };
    // A raw localStorage JS string can contain isolated surrogate units. Do not silently
    // substitute U+FFFD before validating. Preserve a possible BOM for this round-trip check.
    if (new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) !== raw)
      return { ok: false, reason: "invalid-profile", code: "encoding" };
    const now = Date.now(), decoded = decodeProfile(bytes, { nowMs: now, allowLegacyV1: true });
    return { ok: true, bytes: encodeProfile(decoded.profile, now) };
  } catch (error) {
    return { ok: false, reason: "invalid-profile", code: error instanceof ProfileCodecError ? error.code : "schema" };
  }
}

export type ProfileImportFailure =
  | { ok: false; reason: "active-match" | "storage-unavailable" | "stale" | "write-failed" | "no-preview" | "protected-profile" }
  | { ok: false; reason: "invalid-profile"; code: ProfileCodecError["code"] };
export type ProfileImportPreview = {
  token: number; source: DecodedProfile["source"]; current: ProfileV1; incoming: ProfileV1;
};
export type ProfileImportPreparation = { ok: true; preview: ProfileImportPreview } | ProfileImportFailure;
export type ProfileImportCommit = { ok: true } | ProfileImportFailure;
type PendingImport = { token: number; bytes: Uint8Array; expectedMemory: string; expectedRaw: string | null };
let pendingImport: PendingImport | null = null;
let importSequence = 0;
// Invalidate a pre-loss profile preview even if a stale caller bypasses UI cleanup.
useGame.subscribe((next, prev) => {
  if (next.graphicsPaused && !prev.graphicsPaused) importSequence++;
});
function importMenu(s: State): boolean { return !s.graphicsPaused && s.screen === "menu" && s.phase === "attract"; }
function invalidProfile(error: unknown): ProfileImportFailure {
  return { ok: false, reason: "invalid-profile", code: error instanceof ProfileCodecError ? error.code : "schema" };
}
/** Preview only. Caller must request explicit confirmation before committing this token. */
export function prepareProfileImport(bytes: Uint8Array, allowLegacyV1 = false): ProfileImportPreparation {
  pendingImport = null;
  const s = useGame.getState();
  if (!importMenu(s)) return { ok: false, reason: "active-match" };
  if (initial.protected) return { ok: false, reason: "protected-profile" };
  if (!initial.storage) return { ok: false, reason: "storage-unavailable" };
  let decoded: DecodedProfile, canonical: Uint8Array;
  try {
    const now = Date.now();
    decoded = decodeProfile(bytes, { nowMs: now, allowLegacyV1 });
    canonical = encodeProfile(decoded.profile, now);
  } catch (error) { return invalidProfile(error); }
  let raw: string | null;
  try { raw = initial.storage.getItem(KEY); }
  catch { return { ok: false, reason: "storage-unavailable" }; }
  if (!stillOwnsSnapshot(raw)) {
    if (useGame.getState().storageStatus !== "conflict") useGame.setState({ storageStatus: "conflict" });
    return { ok: false, reason: "stale" };
  }
  const current = profileSnapshot(s);
  const token = ++importSequence;
  pendingImport = { token, bytes: canonical, expectedMemory: JSON.stringify(current), expectedRaw: raw };
  return { ok: true, preview: { token, source: decoded.source, current, incoming: decoded.profile } };
}
export function cancelProfileImport(token: number): boolean {
  if (pendingImport?.token !== token) return false;
  pendingImport = null;
  return true;
}
/** Replace the existing v1 record before publishing any state change. */
export function commitProfileImport(token: number): ProfileImportCommit {
  const plan = pendingImport;
  if (!plan || plan.token !== token) return { ok: false, reason: "no-preview" };
  pendingImport = null;
  const s = useGame.getState();
  if (!importMenu(s)) return { ok: false, reason: "active-match" };
  if (plan.token !== importSequence) return { ok: false, reason: "no-preview" };
  if (initial.protected) return { ok: false, reason: "protected-profile" };
  if (!initial.storage) return { ok: false, reason: "storage-unavailable" };
  if (JSON.stringify(profileSnapshot(s)) !== plan.expectedMemory) return { ok: false, reason: "stale" };
  let profile: ProfileV1;
  try { profile = decodeProfile(plan.bytes, { nowMs: Date.now() }).profile; }
  catch (error) { return invalidProfile(error); }
  const raw = JSON.stringify(profile);
  let currentRaw: string | null;
  try { currentRaw = initial.storage.getItem(KEY); }
  catch { return { ok: false, reason: "storage-unavailable" }; }
  // localStorage has no atomic cross-tab compare-and-swap.
  if (!stillOwnsSnapshot(currentRaw)) {
    if (useGame.getState().storageStatus !== "conflict") useGame.setState({ storageStatus: "conflict" });
    return { ok: false, reason: "stale" };
  }
  if (currentRaw !== plan.expectedRaw) return { ok: false, reason: "stale" };
  try { initial.storage.setItem(KEY, raw); }
  catch { return { ok: false, reason: "write-failed" }; }
  lastKnownRaw = raw;
  useGame.setState({ ...profile, stakeOn: false, storageStatus: "ready" });
  return { ok: true };
}

export type TableApi = {
  selectMenuQuality: (choice: MenuQuality) => void;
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
