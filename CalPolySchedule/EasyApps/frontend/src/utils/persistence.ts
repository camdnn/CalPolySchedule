import type { BlockedSlot, LockedSection } from "../props/CaldendarProps.ts";

// Everything a user would lose on refresh: term, courses and every constraint.
export interface SavedState {
  termCode: string | null;
  courses: string[];
  minRating: number;
  openOnly: boolean;
  timeStart: string;
  timeEnd: string;
  preferredDays: string[];
  gapPreference: number;
  daysMode: "balanced" | "minimize";
  blockedSlots: BlockedSlot[];
  lockedSections: LockedSection[];
}

// Single source of truth for first-visit values and "Reset filters".
// minRating 0 = "Any": a rating floor the user never chose would hide results.
export const STATE_DEFAULTS: SavedState = {
  termCode: null,
  courses: [],
  minRating: 0,
  openOnly: false,
  timeStart: "08:00",
  timeEnd: "17:00",
  preferredDays: [],
  gapPreference: 0,
  daysMode: "balanced",
  blockedSlots: [],
  lockedSections: [],
};

type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "mustang-scheduler:v1";

export function saveState(storage: KeyValueStorage, state: SavedState): void {
  storage.setItem(KEY, JSON.stringify(state));
}

export function clearSavedState(storage: KeyValueStorage): void {
  storage.removeItem(KEY);
}

// ── Validation ────────────────────────────────────────────────────────────────
// Storage is user-editable and outlives deploys, so trust nothing: each field
// is checked on its own and falls back to its default if it doesn't fit.
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isTime = (v: unknown): v is string =>
  isStr(v) && /^\d{2}:\d{2}$/.test(v);
const isBlockedSlot = (v: unknown): v is BlockedSlot =>
  isObj(v) && isStr(v.day) && isNum(v.startMin) && isNum(v.endMin);
const isLockedSection = (v: unknown): v is LockedSection =>
  isObj(v) && isStr(v.class_nbr) && isStr(v.label);

function arrayOf<T>(v: unknown, guard: (x: unknown) => x is T): T[] | null {
  return Array.isArray(v) ? v.filter(guard) : null;
}

export function loadSavedState(storage: KeyValueStorage): SavedState | null {
  const raw = storage.getItem(KEY);
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(parsed)) return null;
  const p = parsed;
  const d = STATE_DEFAULTS;
  return {
    termCode: isStr(p.termCode) ? p.termCode : d.termCode,
    courses: arrayOf(p.courses, isStr) ?? d.courses,
    minRating:
      isNum(p.minRating) && p.minRating >= 0 && p.minRating <= 4
        ? p.minRating
        : d.minRating,
    openOnly: typeof p.openOnly === "boolean" ? p.openOnly : d.openOnly,
    timeStart: isTime(p.timeStart) ? p.timeStart : d.timeStart,
    timeEnd: isTime(p.timeEnd) ? p.timeEnd : d.timeEnd,
    preferredDays: arrayOf(p.preferredDays, isStr) ?? d.preferredDays,
    gapPreference: isNum(p.gapPreference) ? p.gapPreference : d.gapPreference,
    daysMode:
      p.daysMode === "balanced" || p.daysMode === "minimize"
        ? p.daysMode
        : d.daysMode,
    blockedSlots: arrayOf(p.blockedSlots, isBlockedSlot) ?? d.blockedSlots,
    lockedSections:
      arrayOf(p.lockedSections, isLockedSection) ?? d.lockedSections,
  };
}
