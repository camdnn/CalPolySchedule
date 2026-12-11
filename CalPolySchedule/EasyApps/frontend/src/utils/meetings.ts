import type { Meeting } from "../props/CaldendarProps.ts";

// A section's meetings. Sections from an older backend carry only their
// first meeting's days/start_time/end_time.
export function meetingsOf(
  section: Meeting & { meetings?: Meeting[] },
): Meeting[] {
  if (section.meetings && section.meetings.length > 0) return section.meetings;
  const { days, start_time, end_time } = section;
  return [{ days, start_time, end_time }];
}
