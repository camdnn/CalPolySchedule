import type { GeneratedSchedule } from "../props/CaldendarProps.ts";

// How generated schedules are ordered in the UI.
export type SortMode =
  | "rating"
  | "compact"
  | "fewest-days"
  | "earliest-start"
  | "latest-end";

// The orderings /api/generate searches for (it returns the true top results).
export type ServerSort = "rating" | "gaps" | "days";

const SERVER_SORT: Record<SortMode, ServerSort | null> = {
  rating: "rating",
  compact: "gaps",
  "fewest-days": "days",
  // Applied in the browser to whatever results are showing.
  "earliest-start": null,
  "latest-end": null,
};

export function serverSortFor(mode: SortMode): ServerSort | null {
  return SERVER_SORT[mode];
}

export interface GenerateResult {
  schedules: GeneratedSchedule[];
  // The server ran out of search time: results are the best it found.
  truncated: boolean;
}

// The backend used to return a bare array. Pages and Render deploy separately,
// so accept both for one release.
// TODO: drop the bare-array form once the new backend has been live a release.
export function parseGenerateResponse(
  body: GenerateResult | GeneratedSchedule[],
): GenerateResult {
  if (Array.isArray(body)) return { schedules: body, truncated: false };
  return { schedules: body.schedules, truncated: Boolean(body.truncated) };
}
