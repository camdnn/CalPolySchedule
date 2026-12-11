import { describe, expect, it } from "vitest";
import { meetingsOf } from "./meetings.ts";

describe("meetingsOf", () => {
  it("returns every meeting of a section that meets at several times", () => {
    const meetings = [
      { days: "MWF", start_time: "09:10:00", end_time: "10:00:00" },
      { days: "R", start_time: "14:10:00", end_time: "15:00:00" },
    ];
    expect(meetingsOf({ ...meetings[0], meetings })).toEqual(meetings);
  });

  it("falls back to the section's own times when the backend sends no meetings", () => {
    expect(meetingsOf({ days: "TR", start_time: "08:10:00", end_time: "09:30:00" })).toEqual([
      { days: "TR", start_time: "08:10:00", end_time: "09:30:00" },
    ]);
  });
});
