import { describe, expect, it } from "vitest";
import { normalizeCourse, parseCourseList } from "./courseInput.ts";

describe("normalizeCourse", () => {
  it.each([
    ["CSC 1001", "CSC 1001"],
    ["csc1001", "CSC 1001"],
    ["  Csc   1001 ", "CSC 1001"],
    ["CSC-1001", "CSC 1001"],
    ["math 1261", "MATH 1261"],
  ])("normalizes %j to %j", (raw, expected) => {
    expect(normalizeCourse(raw)).toBe(expected);
  });

  it.each(["", "   ", "1001", "CSC", "hello world", "CSC 10 01"])(
    "rejects %j",
    (raw) => {
      expect(normalizeCourse(raw)).toBeNull();
    },
  );
});

describe("parseCourseList", () => {
  it("splits on commas, semicolons and newlines, normalizing each entry", () => {
    expect(parseCourseList("csc1001, MATH-1261\nCpe 2010; phys 1410")).toEqual([
      "CSC 1001",
      "MATH 1261",
      "CPE 2010",
      "PHYS 1410",
    ]);
  });

  it("drops junk and duplicates", () => {
    expect(parseCourseList("CSC 1001, ???, csc1001, , MATH 1261")).toEqual([
      "CSC 1001",
      "MATH 1261",
    ]);
  });
});
