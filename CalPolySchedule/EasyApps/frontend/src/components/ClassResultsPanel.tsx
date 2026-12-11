import { CalendarSearch, MapPin, Pin, SearchX, Star, User } from "lucide-react";
import { useEffect } from "react";
import { m } from "motion/react";
import type { ScheduleRowProps } from "../props/CaldendarProps.ts";
import { EmptyState } from "./ui.tsx";
import { meetingsOf } from "../utils/meetings.ts";
import { markShown, staggerIn, wasShown } from "../utils/motion.ts";

// ── Helpers ───────────────────────────────────────────────────────────────────

// "08:00:00" → "8:00 AM"
function formatTime(t: string | null): string {
  if (!t) return "TBD";
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, "0")} ${period}`;
}

// Day code string → "Mon · Wed · Fri"
const DAY_LABEL: Record<string, string> = {
  M: "Mon",
  T: "Tue",
  W: "Wed",
  R: "Thu",
  F: "Fri",
};
function formatDays(d: string | null): string {
  if (!d) return "TBD";
  return d
    .split("")
    .map((ch) => DAY_LABEL[ch] ?? ch)
    .join(" · ");
}

// Rating → semantic text color
function ratingColor(r: number | null): string {
  if (r === null) return "text-muted";
  if (r >= 3.0) return "text-success";
  if (r >= 2.0) return "text-warning";
  return "text-danger";
}

// Seats → semantic color (dot + text share the token)
function seatTone(seats: number | null): { dot: string; text: string } {
  if (seats === null) return { dot: "bg-muted", text: "text-muted" };
  if (seats > 10) return { dot: "bg-success", text: "text-success" };
  if (seats > 0) return { dot: "bg-warning", text: "text-warning" };
  return { dot: "bg-danger", text: "text-danger" };
}

// ── Props ─────────────────────────────────────────────────────────────────────
interface ClassResultsPanelProps {
  // Flat section list returned from /api/schedule
  results: ScheduleRowProps[];
  // Used to differentiate "empty because not searched yet" vs "empty results"
  hasSearched: boolean;
  // Section ids currently pinned by user
  lockedClassNbrs: Set<string>;
  // Toggle pin action delegated to parent state
  onLock: (section: ScheduleRowProps) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function ClassResultsPanel({
  results,
  hasSearched,
  lockedClassNbrs,
  onLock,
}: ClassResultsPanelProps) {
  // Stagger in only the first time these results are shown (not when a tab
  // switch remounts the panel with the same results).
  const playEntrance = !wasShown(results);
  useEffect(() => markShown(results), [results]);

  // Initial onboarding state before first query.
  if (!hasSearched) {
    return (
      <EmptyState
        icon={<CalendarSearch size={20} strokeWidth={2} />}
        title="Ready to build your schedule"
      >
        Add your courses and choose “Find sections” to see every section with
        professor ratings, or “Generate schedules” to get full timetables.
      </EmptyState>
    );
  }

  if (results.length === 0) {
    return (
      <EmptyState
        icon={<SearchX size={20} strokeWidth={2} />}
        title="No sections found"
      >
        Try widening the time range, removing a day filter, or lowering the
        minimum rating.
      </EmptyState>
    );
  }

  // Group by "SUBJ CATALOG_NBR" so each course renders as one card.
  const grouped = results.reduce<Record<string, ScheduleRowProps[]>>(
    (acc, row) => {
      const key = `${row.subject} ${row.catalog_nbr}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(row);
      return acc;
    },
    {},
  );

  const courseKeys = Object.keys(grouped);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      {/* Summary */}
      <p className="text-sm text-muted">
        Found{" "}
        <span className="font-semibold text-fg">
          {results.length} section{results.length !== 1 ? "s" : ""}
        </span>{" "}
        across{" "}
        <span className="font-semibold text-fg">
          {courseKeys.length} course{courseKeys.length !== 1 ? "s" : ""}
        </span>
        {lockedClassNbrs.size > 0 && ` · ${lockedClassNbrs.size} locked`}
      </p>

      {/* Course cards stagger in when they first appear. */}
      {courseKeys.map((courseKey, i) => {
        const sections = grouped[courseKey];
        const courseName = sections[0].descr;

        return (
          <m.section
            key={courseKey}
            {...staggerIn(i, playEntrance)}
            className="overflow-hidden rounded-xl border border-line bg-surface"
          >
            {/* Course header */}
            <header className="flex flex-col gap-1 border-b border-line px-4 py-4 md:px-6">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="text-base font-semibold text-fg">{courseKey}</h3>
                {courseName && (
                  <span className="text-sm text-muted">{courseName}</span>
                )}
              </div>
              <p className="text-xs text-muted">
                {sections.length} section{sections.length !== 1 ? "s" : ""}{" "}
                available
              </p>
            </header>

            {/* Best rating first; unrated (-1) sinks to the bottom. */}
            <ul className="divide-y divide-line">
              {[...sections]
                .sort((a, b) => {
                  const ra =
                    a.overall_rating !== null ? Number(a.overall_rating) : -1;
                  const rb =
                    b.overall_rating !== null ? Number(b.overall_rating) : -1;
                  return rb - ra;
                })
                .map((section) => {
                  const isLocked = lockedClassNbrs.has(
                    String(section.class_nbr),
                  );
                  const rating =
                    section.overall_rating !== null
                      ? Number(section.overall_rating)
                      : null;
                  const seats = section.enrollment_available;
                  const tone = seatTone(seats);

                  return (
                    <li
                      key={`${section.class_nbr}-${section.days}-${section.start_time}-${section.class_section}`}
                      className={`group flex flex-col gap-2 px-4 py-4 transition-colors md:px-6 ${
                        isLocked ? "bg-accent-tint" : "hover:bg-surface-2"
                      }`}
                    >
                      {/* Row 1: days · time · [lock] … seats */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          {meetingsOf(section).map((mtg, i) => (
                            <span
                              key={i}
                              className="flex items-center gap-x-2"
                            >
                              <span className="text-sm font-semibold text-fg">
                                {formatDays(mtg.days)}
                              </span>
                              {mtg.start_time && mtg.end_time && (
                                <span className="whitespace-nowrap text-sm text-muted">
                                  {formatTime(mtg.start_time)}–
                                  {formatTime(mtg.end_time)}
                                </span>
                              )}
                            </span>
                          ))}

                          {/* Lock state is shared with the generated view. */}
                          <button
                            onClick={() => onLock(section)}
                            title={
                              isLocked
                                ? "Unlock this section"
                                : "Lock and regenerate around this section"
                            }
                            aria-pressed={isLocked}
                            className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-xs font-medium transition cursor-pointer ${
                              isLocked
                                ? "border-transparent bg-accent text-on-accent"
                                : "border-line bg-surface text-muted hover:text-fg md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                            }`}
                          >
                            <Pin size={12} strokeWidth={2} aria-hidden="true" />
                            {isLocked ? "Locked" : "Lock"}
                          </button>
                        </div>

                        <div className="flex flex-shrink-0 items-center gap-2 text-xs">
                          <span
                            className={`size-2 rounded-full ${tone.dot}`}
                            aria-hidden="true"
                          />
                          <span className={`font-medium ${tone.text}`}>
                            {seats === null
                              ? "Seats unknown"
                              : seats > 0
                                ? `${seats} open`
                                : "Full"}
                          </span>
                        </div>
                      </div>

                      {/* Row 2: type · section · instructor · rating · location */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <span className="rounded-sm bg-surface-2 px-2 py-1 font-semibold text-fg">
                          {section.component}
                        </span>
                        <span>§{section.class_section}</span>

                        <span className="inline-flex items-center gap-1 text-sm text-fg">
                          <User size={14} strokeWidth={2} aria-hidden="true" className="text-muted" />
                          {section.professor_key ? (
                            <a
                              href={`https://polyratings.dev/professor/${section.professor_key}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline decoration-line-strong underline-offset-2 hover:decoration-current"
                            >
                              {section.instructor_name ?? "Staff"}
                            </a>
                          ) : (
                            (section.instructor_name ?? "Staff")
                          )}
                        </span>

                        {/* Keep "no rating" explicit: unrated ≠ low-rated. */}
                        {rating !== null ? (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${ratingColor(rating)}`}
                          >
                            <Star size={12} strokeWidth={2.5} aria-hidden="true" />
                            {rating.toFixed(1)}
                            {section.num_evals ? (
                              <span className="font-normal text-muted">
                                ({section.num_evals})
                              </span>
                            ) : null}
                          </span>
                        ) : (
                          <span>No rating</span>
                        )}

                        {section.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={12} strokeWidth={2} aria-hidden="true" />
                            {section.location}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
            </ul>
          </m.section>
        );
      })}
    </div>
  );
}
