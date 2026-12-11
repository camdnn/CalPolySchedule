import { describe, expect, it } from "vitest";
import { parseGenerateResponse, serverSortFor } from "./generateResponse.ts";

const schedule = { sections: [], avgRating: 3.2, daysOnCampus: 4, totalGap: 60 };

describe("parseGenerateResponse", () => {
  it("reads the { schedules, truncated } response", () => {
    expect(parseGenerateResponse({ schedules: [schedule], truncated: true })).toEqual({
      schedules: [schedule],
      truncated: true,
    });
  });

  // Pages and Render deploy separately, so for one release the backend may
  // still be the old one that returns a bare array.
  it("accepts the old bare-array response as not truncated", () => {
    expect(parseGenerateResponse([schedule])).toEqual({ schedules: [schedule], truncated: false });
  });
});

describe("serverSortFor", () => {
  it("maps the sorts the server ranks to its sort names", () => {
    expect(serverSortFor("rating")).toBe("rating");
    expect(serverSortFor("compact")).toBe("gaps");
    expect(serverSortFor("fewest-days")).toBe("days");
  });

  it("returns null for sorts applied to the current results in the browser", () => {
    expect(serverSortFor("earliest-start")).toBeNull();
    expect(serverSortFor("latest-end")).toBeNull();
  });
});
