import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { m } from "motion/react";
import {
  CalendarRange,
  CalendarX,
  Check,
  Columns2,
  Copy,
  Hash,
  Pin,
  Star,
  X,
} from "lucide-react";
import type {
  GeneratedSchedule,
  ScheduleRowProps,
} from "../props/CaldendarProps.ts";
import { EmptyState, IconSwap, Odometer } from "./ui.tsx";
import { markShown, move, staggerIn, wasShown } from "../utils/motion.ts";
import type { SortMode } from "../utils/generateResponse.ts";
import { meetingsOf } from "../utils/meetings.ts";

// ── Constants ─────────────────────────────────────────────────────────────────
const GRID_START = 7; // 7 AM
const GRID_END = 21; // 9 PM
const TOTAL_MIN = (GRID_END - GRID_START) * 60;
const GRID_H = 320; // px

const DAYS = ["M", "T", "W", "R", "F"] as const;
const DAY_LABEL: Record<string, string> = {
  M: "Mon",
  T: "Tue",
  W: "Wed",
  R: "Thu",
  F: "Fri",
};

// Categorical tokens (equal OKLCH lightness) — see index.css.
const COURSE_COLORS = [
  "bg-course-1",
  "bg-course-2",
  "bg-course-3",
  "bg-course-4",
  "bg-course-5",
  "bg-course-6",
];

// ── Sort types ────────────────────────────────────────────────────────────────
const SORT_OPTIONS: { key: SortMode; label: string }[] = [
  { key: "rating", label: "Best rating" },
  { key: "compact", label: "Compact day" },
  { key: "fewest-days", label: "Fewest days" },
  { key: "earliest-start", label: "Early start" },
  { key: "latest-end", label: "Late end" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
// Convert "HH:MM:SS" to absolute minutes (used for vertical placement in grid).
function toMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

// Format API time for user-facing labels.
function formatTime(t: string | null): string {
  if (!t) return "TBD";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

// Translate compact day codes from API (`MWF`) into readable labels.
function formatDays(d: string | null): string {
  if (!d) return "TBD";
  return d
    .split("")
    .map((ch) => DAY_LABEL[ch] ?? ch)
    .join(" · ");
}

// Semantic rating colors (text).
function ratingColor(r: number | null): string {
  if (r === null) return "text-muted";
  if (r >= 3.0) return "text-success";
  if (r >= 2.0) return "text-warning";
  return "text-danger";
}

// Semantic rating colors (pill).
function ratingBadge(r: number | null): string {
  if (r === null) return "bg-surface-2 text-muted";
  if (r >= 3.0) return "bg-success-tint text-success";
  if (r >= 2.0) return "bg-warning-tint text-warning";
  return "bg-danger-tint text-danger";
}

// "MWF · 9:10 AM–10:00 AM, R · 2:10 PM–3:00 PM"
function meetingText(s: ScheduleRowProps): string {
  return meetingsOf(s)
    .map(
      (mtg) =>
        formatDays(mtg.days) +
        (mtg.start_time && mtg.end_time
          ? ` · ${formatTime(mtg.start_time)}–${formatTime(mtg.end_time)}`
          : ""),
    )
    .join(", ");
}

function gapLabel(totalGap: number): string {
  return totalGap === 0
    ? "no gaps"
    : `${Math.round(totalGap / 6) / 10}h gaps`;
}

// Schedule-level metrics used for sorting controls.
function getEarliestStart(s: GeneratedSchedule): string {
  return s.sections
    .flatMap(meetingsOf)
    .reduce(
      (min, mtg) =>
        mtg.start_time && (!min || mtg.start_time < min) ? mtg.start_time : min,
      "",
    );
}

function getLatestEnd(s: GeneratedSchedule): string {
  return s.sections
    .flatMap(meetingsOf)
    .reduce(
      (max, mtg) =>
        mtg.end_time && (!max || mtg.end_time > max) ? mtg.end_time : max,
      "",
    );
}

// The server already returns rating / compact / fewest-days results in its
// order (ranked by Bayesian scores the browser doesn't have), so those keep
// it. Early start and late end reorder the current results here.
function sortSchedules(
  list: GeneratedSchedule[],
  mode: SortMode,
): GeneratedSchedule[] {
  const copy = [...list];
  switch (mode) {
    case "earliest-start":
      return copy.sort((a, b) =>
        getEarliestStart(a).localeCompare(getEarliestStart(b)),
      );
    case "latest-end":
      return copy.sort((a, b) =>
        getLatestEnd(b).localeCompare(getLatestEnd(a)),
      );
    default:
      return copy;
  }
}

// Assign stable colors by course key so all schedule cards/grid blocks match.
function courseColorMap(sections: ScheduleRowProps[]): Map<string, string> {
  const keys = [
    ...new Set(sections.map((s) => `${s.subject} ${s.catalog_nbr}`)),
  ];
  return new Map(
    keys.map((k, i) => [k, COURSE_COLORS[i % COURSE_COLORS.length]]),
  );
}


// ── Small pieces ──────────────────────────────────────────────────────────────
function RatingPill({ rating, suffix = "" }: { rating: number | null; suffix?: string }) {
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${ratingBadge(rating)}`}
    >
      {rating !== null ? (
        <>
          <Star size={12} strokeWidth={2.5} aria-hidden="true" />
          {rating.toFixed(2)}
          {suffix}
        </>
      ) : (
        "No ratings"
      )}
    </span>
  );
}

// Neutral toggle button used for sort, compare and class-number controls.
function toggleBtn(on: boolean): string {
  return `inline-flex items-center gap-1 whitespace-nowrap px-3 py-2 text-xs font-medium transition cursor-pointer ${
    on ? "bg-accent-tint text-accent-ink" : "bg-surface text-fg hover:bg-surface-2"
  }`;
}

// ── Mini week grid ─────────────────────────────────────────────────────────────
function WeekGrid({
  sections,
  colorMap,
  height = GRID_H,
}: {
  sections: ScheduleRowProps[];
  colorMap: Map<string, string>;
  height?: number;
}) {
  const hourCount = GRID_END - GRID_START;
  return (
    <div className="overflow-hidden rounded-sm border border-line">
      {/* Day headers */}
      <div className="flex border-b border-line bg-surface-2">
        <div className="w-8 flex-shrink-0" />
        {DAYS.map((d) => (
          <div
            key={d}
            className="flex-1 py-1 text-center text-xs font-medium text-muted"
          >
            {DAY_LABEL[d]}
          </div>
        ))}
      </div>

      {/* Grid body */}
      <div className="flex" style={{ height }}>
        {/* Time labels (every other hour keeps 12px labels from colliding) */}
        <div className="relative w-8 flex-shrink-0 border-r border-line bg-surface-2">
          {Array.from({ length: hourCount }, (_, i) => {
            const hour = GRID_START + i;
            if (i === 0 || i % 2 !== 0) return null;
            return (
              <div
                key={i}
                className="absolute right-1 text-xs leading-none text-muted"
                style={{
                  top: `${(i / hourCount) * 100}%`,
                  transform: "translateY(-50%)",
                }}
              >
                {hour % 12 || 12}
                {hour < 12 ? "a" : "p"}
              </div>
            );
          })}
        </div>

        {/* Day columns */}
        {DAYS.map((day) => (
          <div
            key={day}
            className="relative flex-1 border-l border-line bg-surface first:border-l-0"
          >
            {Array.from({ length: hourCount + 1 }, (_, i) => (
              <div
                key={i}
                className="absolute w-full border-t border-line"
                style={{ top: `${(i / hourCount) * 100}%` }}
              />
            ))}
            {sections
              .flatMap((s) => meetingsOf(s).map((mtg, i) => ({ s, mtg, i })))
              .filter(
                ({ mtg }) =>
                  mtg.days?.includes(day) && mtg.start_time && mtg.end_time,
              )
              .map(({ s, mtg, i }) => {
                // Clock times → % of the display window for absolute placement.
                const startMin = toMin(mtg.start_time!) - GRID_START * 60;
                const endMin = toMin(mtg.end_time!) - GRID_START * 60;
                const topPct = Math.max(0, (startMin / TOTAL_MIN) * 100);
                const heightPct = Math.max(
                  1,
                  ((endMin - startMin) / TOTAL_MIN) * 100,
                );
                const color =
                  colorMap.get(`${s.subject} ${s.catalog_nbr}`) ?? "bg-muted";
                return (
                  <div
                    key={`${s.class_nbr}-${i}-${day}`}
                    className={`absolute inset-x-1 flex flex-col overflow-hidden rounded-sm px-1 text-xs leading-4 font-semibold text-on-course ${color}`}
                    style={{ top: `${topPct}%`, height: `${heightPct}%` }}
                  >
                    <span>{s.subject}</span>
                    <span>{s.catalog_nbr}</span>
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Compare Drawer ─────────────────────────────────────────────────────────────
function CompareDrawer({
  scheduleA,
  scheduleB,
  idxA,
  idxB,
  onClose,
}: {
  scheduleA: GeneratedSchedule;
  scheduleB: GeneratedSchedule;
  idxA: number;
  idxB: number;
  onClose: () => void;
}) {
  // Each schedule gets its own course->color map.
  const cmA = courseColorMap(scheduleA.sections);
  const cmB = courseColorMap(scheduleB.sections);

  // Portaled to <body>: a fixed element inside an ancestor with a transform
  // or filter (tab crossfade, card layout animations) is positioned against
  // that ancestor instead of the viewport, so the drawer would vanish.
  return createPortal(
    <div
      className="elevated fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-xl border-t border-line bg-raised"
      style={{ height: "62dvh" }}
      role="dialog"
      aria-label="Compare schedules"
    >
      {/* Header */}
      <div className="flex flex-shrink-0 items-center justify-between border-b border-line px-6 py-3">
        <h3 className="text-sm font-semibold text-fg">Comparing schedules</h3>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
          aria-label="Close comparison"
        >
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {/* Side-by-side on desktop, stacked on mobile */}
      <div className="flex flex-1 flex-col divide-y divide-line overflow-y-auto md:flex-row md:divide-x md:divide-y-0 md:overflow-hidden">
        {(
          [
            { sched: scheduleA, cm: cmA, idx: idxA },
            { sched: scheduleB, cm: cmB, idx: idxB },
          ] as const
        ).map(({ sched, cm, idx }) => (
          <div key={idx} className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
            <div className="flex flex-shrink-0 items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-fg">
                  Schedule {idx + 1}
                </p>
                <p className="text-xs text-muted">
                  {sched.daysOnCampus} day{sched.daysOnCampus !== 1 ? "s" : ""}{" "}
                  on campus · {gapLabel(sched.totalGap)}
                </p>
              </div>
              <RatingPill rating={sched.avgRating} />
            </div>

            <div className="flex-shrink-0">
              <WeekGrid sections={sched.sections} colorMap={cm} height={200} />
            </div>

            <ul className="flex flex-shrink-0 flex-col gap-1">
              {sched.sections.map((s) => {
                const r =
                  s.overall_rating !== null ? Number(s.overall_rating) : null;
                const dot =
                  cm.get(`${s.subject} ${s.catalog_nbr}`) ?? "bg-muted";
                return (
                  <li
                    key={`${s.class_nbr}-${s.class_section}`}
                    className="flex items-center gap-2 text-xs"
                  >
                    <span className={`size-2 flex-shrink-0 rounded-full ${dot}`} />
                    <span className="w-20 flex-shrink-0 whitespace-nowrap font-medium text-fg">
                      {s.subject} {s.catalog_nbr}
                    </span>
                    <span className="text-muted">{meetingText(s)}</span>
                    {r !== null && (
                      <span className={`ml-auto font-semibold ${ratingColor(r)}`}>
                        {r.toFixed(1)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────
interface GeneratedSchedulesPanelProps {
  schedules: GeneratedSchedule[];
  hasGenerated: boolean;
  // Owned by the parent: a server-ranked sort refetches from /api/generate.
  sortMode: SortMode;
  onSortChange: (mode: SortMode) => void;
  // The server ran out of search time; results are its best so far.
  truncated: boolean;
  // A refetch for a new sort is in flight; the current results stay up.
  busy: boolean;
  onLock: (section: ScheduleRowProps) => void;
  lockedClassNbrs: Set<string>;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function GeneratedSchedulesPanel({
  schedules,
  hasGenerated,
  sortMode,
  onSortChange,
  truncated,
  busy,
  onLock,
  lockedClassNbrs,
}: GeneratedSchedulesPanelProps) {
  // `compareMode`: whether checkboxes + drawer flow is active.
  // `compareSelected`: schedule ids currently selected for comparison.
  // A schedule's id is its index in `schedules` (stable across re-sorts), so
  // per-card state follows the card when sorting moves it.
  const [compareMode, setCompareMode] = useState(false);
  const [compareSelected, setCompare] = useState<number[]>([]);
  // Tracks which schedule cards have their class-number panel expanded.
  const [openNbrCards, setOpenNbrCards] = useState<Set<number>>(new Set());
  // The card whose class numbers were just copied (or failed to copy). This is
  // the end of the user's task, so the confirmation stays put (no timeout).
  // It clears on re-sort. `attempt` re-triggers the failure shake.
  const [copied, setCopied] = useState<{
    id: number;
    ok: boolean;
    attempt: number;
  } | null>(null);
  const copiedId = copied?.ok ? copied.id : null;
  // Bumped per new result set so cards remount and stagger in again.
  const [generation, setGeneration] = useState(0);

  // Reset compare + sort when new schedules arrive.
  // Done during render (not in a useEffect) so React skips the extra paint cycle.
  const [prevSchedules, setPrevSchedules] = useState(schedules);
  if (prevSchedules !== schedules) {
    setPrevSchedules(schedules);
    setGeneration((g) => g + 1);
    setOpenNbrCards(new Set());
    setCompareMode(false);
    setCompare([]);
    setCopied(null);
  }

  // Stagger in only the first time this result set is shown (not when a tab
  // switch remounts the panel with the same schedules).
  const playEntrance = !wasShown(schedules);
  useEffect(() => markShown(schedules), [schedules]);

  if (!hasGenerated) {
    return (
      <EmptyState
        icon={<CalendarRange size={20} strokeWidth={2} />}
        title="Generate conflict-free schedules"
      >
        Add your courses and choose “Generate schedules”. We'll find every
        valid combination, sorted by professor rating.
      </EmptyState>
    );
  }

  if (schedules.length === 0) {
    return (
      <EmptyState
        icon={<CalendarX size={20} strokeWidth={2} />}
        title="No valid schedules found"
      >
        Every combination has a conflict. Try widening filters, removing
        blocked times, or swapping a course.
      </EmptyState>
    );
  }

  const sorted = sortSchedules(schedules, sortMode);
  const idOf = new Map(schedules.map((sched, i) => [sched, i]));
  // On-screen position (0-based) of a schedule id, for "Schedule N" labels.
  const positionOf = (id: number) => sorted.indexOf(schedules[id]);

  // Toggle visibility of the per-card class-number quick panel.
  function toggleNbrs(id: number) {
    setOpenNbrCards((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Copies one class number per line for easy pasting into registration tools.
  async function copyNbrs(id: number, sections: ScheduleRowProps[]) {
    const text = sections.map((s) => s.class_nbr).join("\n");
    const attempt = (copied?.attempt ?? 0) + 1;
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ id, ok: true, attempt });
    } catch {
      setCopied({ id, ok: false, attempt });
    }
  }

  // Keep a rolling selection of at most 2 schedules.
  function toggleCompare(id: number) {
    setCompare((prev) => {
      if (prev.includes(id)) return prev.filter((i) => i !== id);
      if (prev.length >= 2) return [prev[1], id]; // drop oldest
      return [...prev, id];
    });
  }

  // Drawer opens only after compare mode is enabled and exactly two cards picked.
  const compareOpen = compareMode && compareSelected.length === 2;

  return (
    <div
      aria-busy={busy}
      className={`mx-auto flex w-full max-w-3xl flex-col gap-4 transition-opacity ${
        busy ? "opacity-60" : ""
      }`}
    >
      {/* ── Summary · sort · compare ───────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          <span className="font-semibold text-fg">
            <Odometer value={sorted.length} /> schedule
            {sorted.length !== 1 ? "s" : ""}
          </span>{" "}
          found
        </p>

        <div className="flex max-w-full flex-wrap items-center gap-2">
          <div className="fade-x max-w-full overflow-x-auto md:max-w-none">
            <div
              className="flex min-w-max divide-x divide-line overflow-hidden rounded-md border border-line"
              role="radiogroup"
              aria-label="Sort schedules by"
            >
              {SORT_OPTIONS.map(({ key, label }) => (
                <button
                  key={key}
                  role="radio"
                  data-press="off"
                  aria-checked={sortMode === key}
                  onClick={() => {
                    onSortChange(key);
                    setCopied(null);
                  }}
                  className={toggleBtn(sortMode === key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Turning compare off also clears the selection. */}
          <button
            onClick={() => {
              setCompareMode((m) => !m);
              setCompare([]);
            }}
            aria-pressed={compareMode}
            className={`rounded-md border border-line ${toggleBtn(compareMode)}`}
          >
            {compareMode ? (
              <X size={14} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Columns2 size={14} strokeWidth={2} aria-hidden="true" />
            )}
            {compareMode ? "Cancel compare" : "Compare"}
          </button>
        </div>
      </div>

      {truncated && (
        <p className="text-sm text-muted">
          Searched as many combinations as we could; add filters or lock a
          section for guaranteed-best results.
        </p>
      )}

      {compareMode && compareSelected.length < 2 && (
        <p className="text-center text-xs text-muted">
          Select {2 - compareSelected.length} more schedule
          {2 - compareSelected.length !== 1 ? "s" : ""} to compare
        </p>
      )}

      {/* ── Schedule cards ─────────────────────────────────────────────── */}
      {/* New result sets stagger in (capped so long lists don't drag);
          re-sorting slides each card to its new position. */}
      {sorted.map((sched, idx) => {
        const id = idOf.get(sched)!;
        const entrance = staggerIn(idx, playEntrance);
        const cm = courseColorMap(sched.sections);
        const courseKeys = [...cm.keys()];
        const isSelected = compareSelected.includes(id);
        const nbrsOpen = openNbrCards.has(id);

        return (
          <m.article
            key={`${generation}-${id}`}
            layout="position"
            {...entrance}
            transition={{ ...entrance.transition, layout: move }}
            className={`overflow-hidden rounded-xl border bg-surface transition-colors ${
              compareMode && isSelected
                ? "border-accent ring-1 ring-accent"
                : "border-line"
            }`}
          >
            {/* Card header */}
            <header className="flex items-center gap-3 border-b border-line px-4 py-4 md:px-6">
              {compareMode && (
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => toggleCompare(id)}
                  className="size-4 flex-shrink-0 cursor-pointer accent-accent"
                  aria-label={`Select schedule ${idx + 1} for comparison`}
                />
              )}

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h3 className="text-base font-semibold text-fg">
                  Schedule {idx + 1}
                </h3>
                <p className="text-xs text-muted">
                  {sched.daysOnCampus} day{sched.daysOnCampus !== 1 ? "s" : ""}
                  {" · "}
                  {gapLabel(sched.totalGap)}
                  {" · "}
                  {sched.sections.length} section
                  {sched.sections.length !== 1 ? "s" : ""}
                </p>
              </div>

              <RatingPill rating={sched.avgRating} suffix=" avg" />

              <button
                onClick={() => toggleNbrs(id)}
                aria-expanded={nbrsOpen}
                className={`flex-shrink-0 rounded-md border border-line ${toggleBtn(nbrsOpen)}`}
                title="Show class numbers"
              >
                <Hash size={14} strokeWidth={2} aria-hidden="true" />
                <span className="hidden sm:inline">Class numbers</span>
              </button>
            </header>

            {/* Class numbers panel */}
            {nbrsOpen && (
              <div className="reveal flex flex-col gap-2 border-b border-line bg-surface-2 px-4 py-3 md:px-6">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted">
                    Class numbers
                  </span>
                  <button
                    onClick={() => copyNbrs(id, sched.sections)}
                    className={`inline-flex items-center gap-1 rounded-md border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                      copiedId === id
                        ? "border-transparent bg-success-tint text-success"
                        : "border-line bg-surface text-fg hover:bg-surface-2"
                    }`}
                  >
                    <IconSwap swapKey={copiedId === id ? "copied" : "copy"}>
                      {copiedId === id ? (
                        <Check size={14} strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Copy size={14} strokeWidth={2} aria-hidden="true" />
                      )}
                    </IconSwap>
                    {copiedId === id ? "Copied" : "Copy all"}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {sched.sections.map((s) => (
                    <div
                      key={s.class_nbr}
                      className="flex min-w-16 flex-col items-center gap-1 rounded-sm border border-line bg-surface px-3 py-1"
                    >
                      <span className="text-xs text-muted">
                        {s.subject} {s.catalog_nbr}
                      </span>
                      <span className="font-mono text-sm font-semibold text-fg">
                        {s.class_nbr}
                      </span>
                    </div>
                  ))}
                </div>
                {copied?.id === id &&
                  (copied.ok ? (
                    <div
                      role="status"
                      className="flex items-start gap-3 rounded-md bg-success-tint p-3"
                    >
                      <span className="pop-in flex size-8 flex-shrink-0 items-center justify-center rounded-full bg-success text-surface">
                        <Check size={18} strokeWidth={2.5} aria-hidden="true" />
                      </span>
                      <div className="flex flex-col gap-1">
                        <p className="text-sm font-semibold text-fg">
                          {sched.sections.length} class number
                          {sched.sections.length !== 1 ? "s" : ""} copied
                        </p>
                        <p className="text-xs text-muted">
                          Next: paste them into your enrollment cart.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p
                      key={copied.attempt}
                      role="alert"
                      className="shake text-xs text-danger"
                    >
                      Couldn't copy automatically. Select the numbers above
                      and copy them by hand.
                    </p>
                  ))}
              </div>
            )}

            <div className="flex flex-col gap-4 px-4 py-4 md:px-6 md:pb-6">
              {/* Course color legend */}
              <div className="flex flex-wrap gap-2">
                {courseKeys.map((k) => (
                  <span
                    key={k}
                    className={`rounded-sm px-2 py-1 text-xs font-semibold text-on-course ${cm.get(k)}`}
                  >
                    {k}
                  </span>
                ))}
              </div>

              {/* Text summary; the week grid below shows the shape. */}
              <ul className="flex flex-col gap-2">
                {sched.sections.map((s) => {
                  const r =
                    s.overall_rating !== null ? Number(s.overall_rating) : null;
                  const dot =
                    cm.get(`${s.subject} ${s.catalog_nbr}`) ?? "bg-muted";
                  const isLocked = lockedClassNbrs.has(String(s.class_nbr));
                  return (
                    <li
                      key={`${s.class_nbr}-${s.class_section}`}
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
                    >
                      <span className={`size-2 flex-shrink-0 rounded-full ${dot}`} />
                      <span className="flex-shrink-0 font-medium text-fg">
                        {s.subject} {s.catalog_nbr}
                      </span>
                      <span className="flex-shrink-0 text-xs text-muted">
                        {s.component} §{s.class_section}
                      </span>
                      <span className="text-xs text-muted">
                        {meetingText(s)}
                      </span>
                      {s.instructor_name && (
                        <span className="flex w-full items-center gap-2 text-xs text-muted md:ml-auto md:w-auto">
                          {s.instructor_name}
                          {r !== null && (
                            <span className={`font-semibold ${ratingColor(r)}`}>
                              {r.toFixed(1)}
                              {s.num_evals ? (
                                <span className="font-normal text-muted">
                                  {" "}
                                  ({s.num_evals})
                                </span>
                              ) : null}
                            </span>
                          )}
                          {/* Lock/unlock section globally (parent owns state). */}
                          <button
                            onClick={() => onLock(s)}
                            title={isLocked ? "Unlock" : "Lock this section"}
                            aria-label={isLocked ? "Unlock section" : "Lock section"}
                            aria-pressed={isLocked}
                            className={`rounded-sm border p-1 transition cursor-pointer ${
                              isLocked
                                ? "border-transparent bg-accent text-on-accent"
                                : "border-line text-muted hover:text-fg"
                            }`}
                          >
                            <Pin size={12} strokeWidth={2} aria-hidden="true" />
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>

              {/* Week grid */}
              <div className="overflow-x-auto">
                <div className="min-w-64">
                  <WeekGrid sections={sched.sections} colorMap={cm} />
                </div>
              </div>
            </div>
          </m.article>
        );
      })}

      {/* ── Compare drawer ─────────────────────────────────────────────── */}
      {compareOpen && (
        <CompareDrawer
          // Selected ids index `schedules`; labels use on-screen positions.
          scheduleA={schedules[compareSelected[0]]}
          scheduleB={schedules[compareSelected[1]]}
          idxA={positionOf(compareSelected[0])}
          idxB={positionOf(compareSelected[1])}
          onClose={() => {
            setCompare([]);
            setCompareMode(false);
          }}
        />
      )}
    </div>
  );
}
