import { describe, expect, it } from "vitest";
import { resolveTheme } from "./theme.ts";

describe("resolveTheme", () => {
  it("defaults to dark when nothing was saved", () => {
    expect(resolveTheme(null)).toBe("dark");
  });

  it("keeps light when the user explicitly chose it", () => {
    expect(resolveTheme("light")).toBe("light");
  });

  it("treats saved dark and unknown values as dark", () => {
    expect(resolveTheme("dark")).toBe("dark");
    expect(resolveTheme("sepia")).toBe("dark");
  });
});
