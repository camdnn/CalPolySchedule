import { describe, expect, it } from "vitest";
import { pickDefaultTerm } from "./termHelper.ts";

// API order: newest term first (ORDER BY term_code DESC).
const terms = [
  { code: "2272", display: "Winter 2027" },
  { code: "2268", display: "Fall 2026" },
];

describe("pickDefaultTerm", () => {
  it("restores the saved term when it is still offered", () => {
    expect(pickDefaultTerm(terms, "2268")).toEqual(terms[1]);
  });

  it("falls back to the newest term when the saved one is gone", () => {
    expect(pickDefaultTerm(terms, "2258")).toEqual(terms[0]);
  });

  it("uses the newest term when nothing is saved", () => {
    expect(pickDefaultTerm(terms, null)).toEqual(terms[0]);
  });

  it("returns null when no terms are offered", () => {
    expect(pickDefaultTerm([], "2268")).toBeNull();
  });
});
