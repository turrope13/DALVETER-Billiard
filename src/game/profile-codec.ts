import type { CameraMode, ClubLevel, CueId, FeltId } from "./store.ts";

/** Portable local profile only; no transient game state, device or account data. */
export type ProfileV1 = {
  coins: number; cue: CueId; felt: FeltId;
  ownedCues: CueId[]; ownedFelts: FeltId[];
  volume: number; shake: boolean; haptic: boolean; camera: CameraMode;
  wins: number; losses: number; streak: number; bestStreak: number;
  lastDaily: string; lastChalk: number; difficulty: ClubLevel;
  callPocket: boolean; dailyBest: number;
};

const FORMAT = "dalveter-billiard-profile";
export const MAX_PROFILE_BYTES = 16 * 1024;
const MAX_TIMESTAMP = 8_640_000_000_000_000;
const MAX_CLOCK_SKEW_MS = 60_000;

const PROFILE_KEYS = [
  "coins", "cue", "felt", "ownedCues", "ownedFelts", "volume", "shake", "haptic",
  "camera", "wins", "losses", "streak", "bestStreak", "lastDaily", "lastChalk",
  "difficulty", "callPocket", "dailyBest",
] as const satisfies readonly (keyof ProfileV1)[];

// These are the fixed IDs of profile format v1, not a dynamic shop catalog.
const CUES: readonly CueId[] = ["ash", "brass", "ebony", "ivory"];
const FELTS: readonly FeltId[] = ["club", "tournament", "burgundy", "midnight"];
const CAMERAS: readonly CameraMode[] = ["over", "eye"];
const DIFFICULTIES: readonly ClubLevel[] = ["soft", "club", "sharp"];

type ErrorCode = "size" | "encoding" | "json" | "format" | "version" | "legacy" | "schema" | "value" | "reference-time";
const MESSAGES: Record<ErrorCode, string> = {
  size: "Profile file is empty or too large.",
  encoding: "Profile file is not valid UTF-8.",
  json: "Profile file is not valid JSON.",
  format: "Unknown profile format.",
  version: "Unsupported profile version.",
  legacy: "Legacy raw v1 requires explicit approval.",
  schema: "Unexpected or missing profile fields.",
  value: "Invalid profile field value.",
  "reference-time": "Invalid reference time.",
};
export class ProfileCodecError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(MESSAGES[code]);
    this.name = "ProfileCodecError";
    this.code = code;
  }
}
function fail(code: ErrorCode): never { throw new ProfileCodecError(code); }

function referenceTime(nowMs: number): void {
  if (!Number.isSafeInteger(nowMs) || nowMs < 0 || nowMs > MAX_TIMESTAMP) fail("reference-time");
}
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("schema");
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) fail("schema");
  return value as Record<string, unknown>;
}
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function counter(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) fail("value");
  return value;
}
function bool(value: unknown): boolean {
  if (typeof value !== "boolean") fail("value");
  return value;
}
function oneOf<T extends string>(value: unknown, choices: readonly T[]): T {
  if (typeof value !== "string" || !choices.includes(value as T)) fail("value");
  return value as T;
}
function inventory<T extends string>(value: unknown, base: T, choices: readonly T[]): T[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > choices.length) fail("value");
  const ids = value.map(id => oneOf(id, choices));
  if (new Set(ids).size !== ids.length || !ids.includes(base)) fail("value");
  return ids;
}
function date(value: unknown): string {
  if (value === "") return value;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("value");
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) fail("value");
  return value;
}
function volume(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) fail("value");
  return value;
}

function validate(value: unknown, nowMs: number): ProfileV1 {
  const data = object(value);
  if (!exactKeys(data, PROFILE_KEYS)) fail("schema");
  const ownedCues = inventory(data.ownedCues, "ash", CUES);
  const ownedFelts = inventory(data.ownedFelts, "club", FELTS);
  const cue = oneOf(data.cue, CUES), felt = oneOf(data.felt, FELTS);
  if (!ownedCues.includes(cue) || !ownedFelts.includes(felt)) fail("value");
  const lastChalk = counter(data.lastChalk);
  if (lastChalk > Math.min(MAX_TIMESTAMP, nowMs + MAX_CLOCK_SKEW_MS)) fail("value");
  return {
    coins: counter(data.coins), cue, felt, ownedCues, ownedFelts,
    volume: volume(data.volume), shake: bool(data.shake), haptic: bool(data.haptic),
    camera: oneOf(data.camera, CAMERAS), wins: counter(data.wins), losses: counter(data.losses),
    streak: counter(data.streak), bestStreak: counter(data.bestStreak),
    lastDaily: date(data.lastDaily), lastChalk, difficulty: oneOf(data.difficulty, DIFFICULTIES),
    callPocket: bool(data.callPocket), dailyBest: counter(data.dailyBest),
  };
}

export function encodeProfile(profile: ProfileV1, nowMs: number): Uint8Array {
  referenceTime(nowMs);
  // A caller may hold the full store. Project known fields rather than spreading it.
  const source = object(profile);
  const selected = Object.fromEntries(PROFILE_KEYS.map(key => [key, source[key]]));
  const canonical = validate(selected, nowMs);
  const bytes = new TextEncoder().encode(JSON.stringify({ format: FORMAT, version: 1, profile: canonical }, null, 2) + "\n");
  if (bytes.byteLength > MAX_PROFILE_BYTES) fail("size");
  return bytes;
}

/** JSON.parse validates grammar and decodes values. It cannot detect discarded duplicate keys.
 * Walk the original, already-valid text before use; each object keeps its own decoded key set.
 * Bounded by MAX_PROFILE_BYTES, nonrecursive even for malformed-schema deep JSON.
 * Values/escapes follow JSON.parse semantics; no normalization of legitimate whitespace or keys.
 */
function rejectDuplicateMembers(text: string): void {
  const scopes: (Set<string> | null)[] = []; // null is an array, not an object member scope
  const whitespace = (c: string | undefined) => c === " " || c === "\t" || c === "\r" || c === "\n";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") scopes.push(new Set<string>());
    else if (ch === "[") scopes.push(null);
    else if (ch === "}" || ch === "]") scopes.pop();
    else if (ch === '"') {
      const start = i;
      // The grammar check guarantees closing quotes and valid escapes. Skip each escaped code unit.
      for (i++; i < text.length && text[i] !== '"'; i++) if (text[i] === "\\") i++;
      let after = i + 1;
      while (whitespace(text[after])) after++;
      // In valid JSON only a member name is followed by a colon.
      if (text[after] === ":") {
        const scope = scopes[scopes.length - 1];
        const key: string = JSON.parse(text.slice(start, i + 1));
        if (!scope || scope.has(key)) fail("json");
        scope.add(key);
      }
    }
  }
}

/** Shared strict JSON grammar/member parser; a legacy startup record may
 * have incomplete known fields, but ambiguity or unknown fields must not
 * confer write authority on a downgraded or recovering app. */
function parseProfileObject(text: string): Record<string, unknown> {
  let parsed: unknown;
  try { parsed = JSON.parse(text); rejectDuplicateMembers(text); }
  catch { fail("json"); }
  return object(parsed);
}
export function parseKnownLegacyStorage(raw: string): Record<string, unknown> {
  if (typeof raw !== "string" || !raw.length || raw.length > MAX_PROFILE_BYTES) fail("size");
  const bytes = new TextEncoder().encode(raw);
  if (bytes.byteLength > MAX_PROFILE_BYTES) fail("size");
  if (new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) !== raw) fail("encoding");
  const data = parseProfileObject(raw);
  if (Object.keys(data).some(key => !(PROFILE_KEYS as readonly string[]).includes(key))) fail("schema");
  return data;
}

/** A correctly parsed legacy root does not imply write authority. A string
 * outside a fixed v1 enum may be an unversioned future ID or old malformed
 * data; neither can be identified reliably. Keep the known-field projection
 * playable, but preserve the exact source and refuse durable replacement.
 * Missing/wrong-type fields and duplicate known IDs keep existing salvage
 * semantics. Future schemas must explicitly version incompatible changes. */
export function hasUnrecognizedLegacyEnum(data: Record<string, unknown>): boolean {
  const unknownString = (value: unknown, choices: readonly string[]) =>
    typeof value === "string" && !choices.includes(value);
  const unknownInventory = (value: unknown, choices: readonly string[]) =>
    Array.isArray(value) && value.some(id => unknownString(id, choices));
  return unknownString(data.cue, CUES) || unknownString(data.felt, FELTS) ||
    unknownString(data.camera, CAMERAS) || unknownString(data.difficulty, DIFFICULTIES) ||
    unknownInventory(data.ownedCues, CUES) || unknownInventory(data.ownedFelts, FELTS);
}

export type DecodedProfile = { profile: ProfileV1; source: "envelope-v1" | "legacy-v1" };
export function decodeProfile(bytes: Uint8Array, options: { nowMs: number; allowLegacyV1?: boolean }): DecodedProfile {
  referenceTime(options.nowMs);
  // File picker must also check File.size before allocating the byte buffer.
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > MAX_PROFILE_BYTES) fail("size");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { fail("encoding"); }
  const data = parseProfileObject(text);
  if (["format", "version", "profile"].some(key => Object.hasOwn(data, key))) {
    if (!exactKeys(data, ["format", "version", "profile"])) fail("schema");
    if (data.format !== FORMAT) fail("format");
    if (data.version !== 1) fail("version");
    return { profile: validate(data.profile, options.nowMs), source: "envelope-v1" };
  }
  if (!exactKeys(data, PROFILE_KEYS)) fail("schema");
  if (!options.allowLegacyV1) fail("legacy");
  return { profile: validate(data, options.nowMs), source: "legacy-v1" };
}
