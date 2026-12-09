import { describe, expect, it } from "vitest";
import { loadSavedState, saveState, type SavedState } from "./persistence.ts";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    raw: data,
  };
}

const state: SavedState = {
  termCode: "2272",
  courses: ["CSC 1001", "MATH 1261"],
  minRating: 2.5,
  openOnly: true,
  timeStart: "09:00",
  timeEnd: "16:00",
  preferredDays: ["Monday", "Wednesday"],
  gapPreference: 15,
  daysMode: "minimize",
  blockedSlots: [{ day: "M", startMin: 480, endMin: 540 }],
  lockedSections: [{ class_nbr: "1234", label: "CSC 1001 LEC §01" }],
};

describe("saved state", () => {
  it("round-trips everything that was saved", () => {
    const storage = fakeStorage();
    saveState(storage, state);
    expect(loadSavedState(storage)).toEqual(state);
  });

  it("returns null when nothing was saved", () => {
    expect(loadSavedState(fakeStorage())).toBeNull();
  });

  it("returns null (and does not throw) for corrupt data", () => {
    const storage = fakeStorage({ "mustang-scheduler:v1": "{not json" });
    expect(loadSavedState(storage)).toBeNull();
  });

  it("returns null when the saved value is not an object", () => {
    const storage = fakeStorage({ "mustang-scheduler:v1": "42" });
    expect(loadSavedState(storage)).toBeNull();
  });

  it("drops invalid fields and fills them from defaults", () => {
    const storage = fakeStorage({
      "mustang-scheduler:v1": JSON.stringify({
        ...state,
        minRating: "high",
        daysMode: "sometimes",
        courses: ["CSC 1001", 7],
        blockedSlots: "nope",
      }),
    });
    const loaded = loadSavedState(storage);
    expect(loaded?.minRating).toBe(0);
    expect(loaded?.daysMode).toBe("balanced");
    expect(loaded?.courses).toEqual(["CSC 1001"]);
    expect(loaded?.blockedSlots).toEqual([]);
    // Valid fields survive.
    expect(loaded?.termCode).toBe("2272");
    expect(loaded?.timeStart).toBe("09:00");
  });
});
