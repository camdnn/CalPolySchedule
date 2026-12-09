import { useState, useEffect, useRef, useCallback } from "react";
import type { Term } from "../utils/termHelper.ts";
import type {
  ScheduleRowProps,
  CourseProps,
  ApiTermRowProps,
  GeneratedSchedule,
  BlockedSlot,
  LockedSection,
} from "../props/CaldendarProps.ts";
import ClassResultsPanel from "./ClassResultsPanel.tsx";
import GeneratedSchedulesPanel from "./GeneratedSchedulesPanel.tsx";
import WeekBlockGrid from "./WeekBlockGrid.tsx";
import LoadingStatus from "./LoadingStatus.tsx";
import { FieldLabel, ErrorState, Spinner } from "./ui.tsx";
import {
  CalendarDays,
  ChevronDown,
  Menu,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";

// ── Constants / helpers ───────────────────────────────────────────────────────
// Maps UI day labels to backend single-letter day codes.
const DAY_TO_CODE: Record<string, string> = {
  Monday: "M",
  Tuesday: "T",
  Wednesday: "W",
  Thursday: "R",
  Friday: "F",
};
const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

// Single source of truth for initial filter values and reset behavior.
const DEFAULTS = {
  minRating: 2.0,
  openOnly: false,
  timeStart: "08:00",
  timeEnd: "17:00",
  preferredDays: [] as string[],
  gapPreference: 0, // minutes; 0 = no preference / compact
  daysMode: "balanced" as "balanced" | "minimize",
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

// "08:30" → "8:30 AM"
function fmtTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

type ViewMode = "sections" | "schedules";

// ── Filter chip helpers ───────────────────────────────────────────────────────
interface Chip {
  label: string;
  onRemove: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Dashboard() {
  // ── Term + courses ───────────────────────────────────────────────────────
  // `terms` loaded from backend; `selectedTerm` drives every schedule query.
  const [terms, setTerms] = useState<Term[]>([]);
  const [selectedTerm, setSelectedTerm] = useState<Term | null>(null);
  // User-requested courses, plus active input textbox value.
  const [courses, setCourses] = useState<CourseProps[]>([]);
  const [currentCourse, setCurrentCourse] = useState("");

  // ── Filter sliders / toggles ─────────────────────────────────────────────
  const [minRating, setMinRating] = useState(DEFAULTS.minRating);
  const [openOnly, setOpenOnly] = useState(DEFAULTS.openOnly);
  const [timeStart, setTimeStart] = useState(DEFAULTS.timeStart);
  const [timeEnd, setTimeEnd] = useState(DEFAULTS.timeEnd);
  const [preferredDays, setPreferredDays] = useState<string[]>(
    DEFAULTS.preferredDays,
  );
  const [gapPreference, setGapPreference] = useState(DEFAULTS.gapPreference);
  const [daysMode, setDaysMode] = useState<"balanced" | "minimize">(
    DEFAULTS.daysMode,
  );

  // ── Block grid ───────────────────────────────────────────────────────────
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
  const [showBlockGrid, setShowBlockGrid] = useState(false);

  // ── Locked sections ──────────────────────────────────────────────────────
  const [lockedSections, setLockedSections] = useState<LockedSection[]>([]);

  // ── Results state ────────────────────────────────────────────────────────
  // Flat section results from /api/schedule.
  const [sections, setSections] = useState<ScheduleRowProps[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);

  // Combination results from /api/generate.
  const [generatedSchedules, setGeneratedSchedules] = useState<
    GeneratedSchedule[]
  >([]);
  const [hasGenerated, setHasGenerated] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState(false);
  const [progressCount, setProgressCount] = useState(0);

  // Controls whether right panel shows section rows or generated combos.
  const [viewMode, setViewMode] = useState<ViewMode>("sections");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // On mobile, open the sidebar by default so filters are immediately visible.
  useEffect(() => {
    if (window.innerWidth < 768) setSidebarOpen(true);
  }, []);

  // Load terms on mount (and on retry).
  // If backend returns terms sorted newest-first, first item becomes default.
  const [termsError, setTermsError] = useState(false);
  const loadTerms = useCallback(() => {
    setTermsError(false);
    fetchJson<ApiTermRowProps[]>("/api/terms")
      .then((rows) => {
        const mapped = rows.map((r) => ({
          code: r.term_code,
          display: r.term_name,
        }));
        setTerms(mapped);
        setSelectedTerm(mapped[0] ?? null);
      })
      .catch((e) => {
        console.error("Failed to load terms:", e);
        setTermsError(true);
      });
  }, []);
  useEffect(loadTerms, [loadTerms]);

  // ── Progress simulation while generating ─────────────────────────────────
  const progressRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (isGenerating) {
      // Fake progress ticker for perceived responsiveness while backend computes.
      setProgressCount(0);
      progressRef.current = setInterval(() => {
        setProgressCount((p) => p + Math.floor(Math.random() * 45 + 15));
      }, 120);
    } else {
      if (progressRef.current) clearInterval(progressRef.current);
    }
    return () => {
      if (progressRef.current) clearInterval(progressRef.current);
    };
  }, [isGenerating]);

  // ── Shared URL params ────────────────────────────────────────────────────
  // Centralized query builder so /schedule and /generate stay in sync.
  // Non-empty optional filters are conditionally appended.
  const buildParams = useCallback((): URLSearchParams => {
    const params = new URLSearchParams({
      term: selectedTerm!.code,
      courses: courses.map((c) => c.number).join(","),
      minRating: String(minRating),
      startTime: timeStart,
      endTime: timeEnd,
    });
    if (openOnly) params.set("openOnly", "true");
    if (preferredDays.length > 0) {
      const codes = preferredDays
        .map((d) => DAY_TO_CODE[d])
        .filter(Boolean)
        .join(",");
      if (codes) params.set("days", codes);
    }
    if (blockedSlots.length > 0) {
      params.set("blockedTimes", JSON.stringify(blockedSlots));
    }
    if (lockedSections.length > 0) {
      params.set(
        "lockedClassNbrs",
        lockedSections.map((s) => s.class_nbr).join(","),
      );
    }
    return params;
  }, [
    selectedTerm,
    courses,
    minRating,
    openOnly,
    timeStart,
    timeEnd,
    preferredDays,
    blockedSlots,
    lockedSections,
  ]);

  // ── Find Sections ─────────────────────────────────────────────────────────
  // Fetches raw section rows with current filters.
  const handleFindSections = async () => {
    if (!selectedTerm || courses.length === 0) return;
    setSidebarOpen(false); // auto-close drawer on mobile
    setIsSearching(true);
    setSearchError(false);
    setViewMode("sections");
    try {
      const rows = await fetchJson<ScheduleRowProps[]>(
        `/api/schedule?${buildParams()}`,
      );
      setSections(rows);
      setHasSearched(true);
    } catch (e) {
      console.error("Find sections failed:", e);
      setSearchError(true);
    } finally {
      setIsSearching(false);
    }
  };

  // ── Generate Schedules ────────────────────────────────────────────────────
  // Fetches conflict-free schedule combinations computed server-side.
  const handleGenerateSchedules = async () => {
    if (!selectedTerm || courses.length === 0) return;
    setSidebarOpen(false); // auto-close drawer on mobile
    setIsGenerating(true);
    setGenerateError(false);
    setViewMode("schedules");
    try {
      const scheds = await fetchJson<GeneratedSchedule[]>(
        `/api/generate?${buildParams()}`,
      );
      setGeneratedSchedules(scheds);
      setHasGenerated(true);
    } catch (e) {
      console.error("Generate failed:", e);
      setGenerateError(true);
    } finally {
      setIsGenerating(false);
    }
  };

  // ── Lock / unlock a section ───────────────────────────────────────────────
  // Locks are identified by class number and fed back into both endpoints.
  const handleLock = useCallback((section: ScheduleRowProps) => {
    const nbr = String(section.class_nbr);
    setLockedSections((prev) => {
      const exists = prev.some((s) => s.class_nbr === nbr);
      if (exists) return prev.filter((s) => s.class_nbr !== nbr); // unlock
      return [
        ...prev,
        {
          class_nbr: nbr,
          label: `${section.subject} ${section.catalog_nbr} ${section.component} §${section.class_section}`,
        },
      ];
    });
  }, []);

  const lockedClassNbrs = new Set(lockedSections.map((s) => s.class_nbr));
  // Set form is optimized for O(1) lookup during render.

  // ── Course input helpers ──────────────────────────────────────────────────
  // Normalizes text and avoids duplicate course entries.
  const addCourse = (raw: string) => {
    const number = raw.toUpperCase().trim();
    if (!number) return;
    setCourses((prev) => {
      const existing = new Set(prev.map((c) => c.number));
      if (existing.has(number)) return prev;
      return [...prev, { id: Date.now().toString() + Math.random(), number }];
    });
  };

  const handleCourseAdd = () => {
    addCourse(currentCourse);
    setCurrentCourse("");
  };

  // Multi-paste: "CSC 101, MATH 142\nCPE 202" → multiple courses
  // This gives users a fast way to add a full quarter load at once.
  const handleCoursePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (text.includes(",") || text.includes("\n")) {
      e.preventDefault();
      text
        .split(/[,\n]+/)
        .map((t) => t.trim().toUpperCase())
        .filter((t) => /^[A-Z]+\s+\d+/.test(t))
        .forEach(addCourse);
      setCurrentCourse("");
    }
  };

  const removeCourse = (id: string) =>
    setCourses((prev) => prev.filter((c) => c.id !== id));

  const toggleDay = (day: string) =>
    setPreferredDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );

  // ── Reset filters ─────────────────────────────────────────────────────────
  // Resets every tunable constraint but keeps selected term/courses.
  const resetFilters = () => {
    setMinRating(DEFAULTS.minRating);
    setOpenOnly(DEFAULTS.openOnly);
    setTimeStart(DEFAULTS.timeStart);
    setTimeEnd(DEFAULTS.timeEnd);
    setPreferredDays([]);
    setGapPreference(DEFAULTS.gapPreference);
    setDaysMode(DEFAULTS.daysMode);
    setBlockedSlots([]);
    setLockedSections([]);
  };

  // ── Active filter chips ───────────────────────────────────────────────────
  // Chips mirror only non-default filters; each chip owns its clear action.
  const activeChips: Chip[] = [
    minRating !== DEFAULTS.minRating && {
      label: `Min rating ${minRating.toFixed(1)}`,
      onRemove: () => setMinRating(DEFAULTS.minRating),
    },
    openOnly && {
      label: "Open only",
      onRemove: () => setOpenOnly(false),
    },
    timeStart !== DEFAULTS.timeStart && {
      label: `from ${fmtTime(timeStart)}`,
      onRemove: () => setTimeStart(DEFAULTS.timeStart),
    },
    timeEnd !== DEFAULTS.timeEnd && {
      label: `until ${fmtTime(timeEnd)}`,
      onRemove: () => setTimeEnd(DEFAULTS.timeEnd),
    },
    preferredDays.length > 0 && {
      label: preferredDays.map((d) => d.slice(0, 3)).join(" · "),
      onRemove: () => setPreferredDays([]),
    },
    gapPreference > 0 && {
      label: `~${gapPreference}min gap`,
      onRemove: () => setGapPreference(0),
    },
    daysMode !== DEFAULTS.daysMode && {
      label: "Minimize days",
      onRemove: () => setDaysMode("balanced"),
    },
    lockedSections.length > 0 && {
      label: `${lockedSections.length} locked`,
      onRemove: () => setLockedSections([]),
    },
    blockedSlots.length > 0 && {
      label: "Times blocked",
      onRemove: () => setBlockedSlots([]),
    },
  ].filter(Boolean) as Chip[];

  const canSearch = !!selectedTerm && courses.length > 0;
  // Slider fill percentages power CSS linear-gradient tracks.
  const sliderPct = (minRating / 4) * 100;
  const gapSliderPct = (gapPreference / 60) * 100;
  const pctStyle = (pct: number) =>
    ({ "--pct": `${pct}%` }) as React.CSSProperties;
  // Default generated-schedule sort follows "days mode" preference.
  const defaultSort =
    daysMode === "minimize" ? ("fewest-days" as const) : ("rating" as const);

  // Shared class strings so controls that look alike behave alike.
  const inputCls =
    "w-full rounded-sm border border-line bg-surface px-3 py-2 text-base text-fg outline-none placeholder:text-muted focus:border-accent";
  const toggleCls = (on: boolean) =>
    `rounded-sm px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
      on
        ? "bg-accent-tint text-accent-ink"
        : "text-fg hover:bg-surface"
    }`;
  const removeBtnCls =
    "rounded-sm p-1 text-muted hover:bg-surface hover:text-danger cursor-pointer";

  // App shell is locked to the viewport: the document never scrolls.
  // The sidebar is a fixed-height column; only <main> scrolls results.
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      {/* ── Mobile header ────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 flex h-14 flex-shrink-0 items-center gap-3 border-b border-line bg-surface px-4 md:hidden">
        <button
          onClick={() => setSidebarOpen((prev) => !prev)}
          className="rounded-md p-2 text-fg hover:bg-surface-2 cursor-pointer"
          aria-label={sidebarOpen ? "Close menu" : "Open menu"}
        >
          {sidebarOpen ? (
            <X size={20} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Menu size={20} strokeWidth={2} aria-hidden="true" />
          )}
        </button>
        <Wordmark />
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* ── Sidebar backdrop (mobile only) ───────────────────────────── */}
        {sidebarOpen && (
          <div
            className="fixed inset-x-0 top-14 bottom-0 z-30 bg-scrim md:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* ── Sidebar ──────────────────────────────────────────────────── */}
        {/* Mobile: drawer below the 56px header. Desktop: full-height column.
            Groups scroll internally; the action footer never moves. */}
        <aside
          className={`fixed md:static top-14 bottom-0 md:h-full left-0 z-40 flex w-80 flex-shrink-0 flex-col border-r border-line bg-surface transform transition-transform duration-300 ease-in-out md:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
            <div className="hidden px-2 pt-2 pb-2 md:block">
              <Wordmark />
            </div>

            {/* ── Group 1: What ─────────────────────────────────────── */}
            <SidebarGroup title="What">
              <div className="flex flex-col gap-2">
                <FieldLabel>Term</FieldLabel>
                <div className="flex flex-col gap-1">
                  {terms.map((term) => (
                    <button
                      key={term.code}
                      onClick={() => setSelectedTerm(term)}
                      aria-pressed={selectedTerm?.code === term.code}
                      className={`w-full text-left ${toggleCls(selectedTerm?.code === term.code)}`}
                    >
                      {term.display}
                    </button>
                  ))}
                  {terms.length === 0 && !termsError && <LoadingStatus />}
                  {termsError && (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-2 rounded-sm bg-danger-tint px-3 py-2"
                    >
                      <span className="text-xs text-danger">
                        Couldn't load terms
                      </span>
                      <button
                        onClick={loadTerms}
                        className="inline-flex items-center gap-1 text-xs font-medium text-fg hover:underline cursor-pointer"
                      >
                        <RotateCcw size={12} strokeWidth={2} aria-hidden="true" />
                        Try again
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <FieldLabel htmlFor="course-input">Courses</FieldLabel>
                <div className="flex gap-2">
                  <input
                    id="course-input"
                    type="text"
                    value={currentCourse}
                    onChange={(e) => setCurrentCourse(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleCourseAdd()}
                    onPaste={handleCoursePaste}
                    placeholder="e.g. CSC 1001"
                    className={`flex-1 ${inputCls}`}
                  />
                  <button
                    onClick={handleCourseAdd}
                    aria-label="Add course"
                    className="rounded-sm border border-line bg-surface px-3 text-fg hover:bg-surface-2 cursor-pointer"
                  >
                    <Plus size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
                <p className="text-xs text-muted">
                  Paste "CSC 1001, MATH 1261" to add several at once.
                </p>
                {courses.length > 0 && (
                  <ul className="flex flex-col gap-1">
                    {courses.map((course) => (
                      <li
                        key={course.id}
                        className="flex items-center justify-between rounded-sm bg-surface py-1 pr-1 pl-3"
                      >
                        <span className="text-sm font-medium text-fg">
                          {course.number}
                        </span>
                        <button
                          onClick={() => removeCourse(course.id)}
                          aria-label={`Remove ${course.number}`}
                          className={removeBtnCls}
                        >
                          <X size={14} strokeWidth={2} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {lockedSections.length > 0 && (
                <div className="flex flex-col gap-2">
                  <FieldLabel>Locked sections</FieldLabel>
                  <ul className="flex flex-col gap-1">
                    {lockedSections.map((s) => (
                      <li
                        key={s.class_nbr}
                        className="flex items-center justify-between rounded-sm bg-accent-tint py-1 pr-1 pl-3"
                      >
                        <span className="flex items-center gap-2 text-xs font-medium text-accent-ink">
                          <Pin size={12} strokeWidth={2} aria-hidden="true" />
                          {s.label}
                        </span>
                        <button
                          onClick={() =>
                            setLockedSections((prev) =>
                              prev.filter((l) => l.class_nbr !== s.class_nbr),
                            )
                          }
                          aria-label={`Unlock ${s.label}`}
                          className={removeBtnCls}
                        >
                          <X size={14} strokeWidth={2} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </SidebarGroup>

            {/* ── Group 2: Filters ──────────────────────────────────── */}
            <SidebarGroup title="Filters">
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <FieldLabel htmlFor="min-rating">Min rating</FieldLabel>
                  <span className="text-sm font-semibold text-fg">
                    {minRating.toFixed(1)}
                    <span className="font-normal text-muted"> / 4.0</span>
                  </span>
                </div>
                <input
                  id="min-rating"
                  type="range"
                  min="0"
                  max="4"
                  step="0.1"
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value))}
                  className="slider w-full"
                  style={pctStyle(sliderPct)}
                />
                <div className="flex justify-between text-xs text-muted">
                  <span>Any</span>
                  <span>Excellent</span>
                </div>
              </div>

              <button
                role="switch"
                aria-checked={openOnly}
                onClick={() => setOpenOnly((v) => !v)}
                className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
              >
                <span className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-muted">
                    Open sections only
                  </span>
                  <span className="text-xs text-muted">
                    Hide sections with no seats
                  </span>
                </span>
                <span
                  className={`relative h-6 w-10 flex-shrink-0 rounded-full transition-colors duration-200 ${openOnly ? "bg-accent" : "bg-line-strong"}`}
                >
                  <span
                    className={`absolute top-1 size-4 rounded-full bg-surface transition-transform duration-200 ${openOnly ? "translate-x-5" : "translate-x-1"}`}
                  />
                </span>
              </button>

              <div className="flex flex-col gap-2">
                <FieldLabel>Time range</FieldLabel>
                <div className="flex flex-col gap-2">
                  {(
                    [
                      ["Start", timeStart, setTimeStart],
                      ["End", timeEnd, setTimeEnd],
                    ] as const
                  ).map(([label, value, setValue]) => (
                    <label key={label} className="flex items-center gap-3">
                      <span className="w-8 text-xs text-muted">{label}</span>
                      <input
                        type="time"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        className={`min-w-0 flex-1 ${inputCls}`}
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  onClick={() => setShowBlockGrid((v) => !v)}
                  aria-expanded={showBlockGrid}
                  className="flex w-full items-center justify-between text-xs font-medium text-muted hover:text-fg cursor-pointer"
                >
                  <span>
                    Blocked times
                    {blockedSlots.length > 0 ? ` (${blockedSlots.length})` : ""}
                  </span>
                  <ChevronDown
                    size={14}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={`transition-transform ${showBlockGrid ? "rotate-180" : ""}`}
                  />
                </button>
                {showBlockGrid && (
                  <WeekBlockGrid
                    value={blockedSlots}
                    onChange={setBlockedSlots}
                  />
                )}
              </div>
            </SidebarGroup>

            {/* ── Group 3: Preferences ──────────────────────────────── */}
            <SidebarGroup title="Preferences">
              <div className="flex flex-col gap-2">
                <FieldLabel>Preferred days</FieldLabel>
                <div className="flex flex-wrap gap-1">
                  {DAYS_OF_WEEK.map((day) => (
                    <button
                      key={day}
                      onClick={() => toggleDay(day)}
                      aria-pressed={preferredDays.includes(day)}
                      className={`border border-line ${toggleCls(preferredDays.includes(day))}`}
                    >
                      {day.slice(0, 3)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Changes default sort of generated schedules client-side. */}
              <div className="flex flex-col gap-2">
                <FieldLabel>Days on campus</FieldLabel>
                <div
                  className="flex overflow-hidden rounded-sm border border-line"
                  role="radiogroup"
                  aria-label="Days on campus"
                >
                  {(["balanced", "minimize"] as const).map((mode) => (
                    <button
                      key={mode}
                      role="radio"
                      aria-checked={daysMode === mode}
                      onClick={() => setDaysMode(mode)}
                      className={`flex-1 py-2 text-sm font-medium transition-colors cursor-pointer ${
                        daysMode === mode
                          ? "bg-accent-tint text-accent-ink"
                          : "bg-surface text-fg hover:bg-surface-2"
                      }`}
                    >
                      {mode === "balanced" ? "Balanced" : "Minimize"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between">
                  <FieldLabel htmlFor="gap-pref">Gap between classes</FieldLabel>
                  <span className="text-xs text-muted">
                    {gapPreference === 0 ? "Compact" : `~${gapPreference} min`}
                  </span>
                </div>
                <input
                  id="gap-pref"
                  type="range"
                  min="0"
                  max="60"
                  step="15"
                  value={gapPreference}
                  onChange={(e) => setGapPreference(Number(e.target.value))}
                  className="slider w-full"
                  style={pctStyle(gapSliderPct)}
                />
                <div className="flex justify-between text-xs text-muted">
                  <span>Compact</span>
                  <span>Spread out</span>
                </div>
              </div>
            </SidebarGroup>
          </div>

          {/* ── Action footer ───────────────────────────────────────── */}
          {/* "Find Sections" and "Generate Schedules" share filters but hit
              different backend endpoints for different result types. */}
          <div className="flex flex-shrink-0 flex-col gap-2 border-t border-line bg-surface p-4">
            <button
              onClick={handleGenerateSchedules}
              disabled={!canSearch || isGenerating}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-accent py-3 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-accent"
            >
              {isGenerating ? (
                <>
                  <Spinner />
                  Building…
                </>
              ) : (
                <>
                  <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
                  Generate schedules
                </>
              )}
            </button>
            <button
              onClick={handleFindSections}
              disabled={!canSearch || isSearching}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-line bg-surface py-2 text-sm font-medium text-fg transition-colors hover:bg-surface-2 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-surface"
            >
              {isSearching ? (
                <>
                  <Spinner />
                  Searching…
                </>
              ) : (
                <>
                  <Search size={16} strokeWidth={2} aria-hidden="true" />
                  Find sections
                </>
              )}
            </button>
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted">
                {!canSearch ? "Pick a term and add a course" : ""}
              </p>
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
              >
                <RotateCcw size={12} strokeWidth={2} aria-hidden="true" />
                Reset filters
              </button>
            </div>
          </div>
        </aside>

        {/* ── Main area ────────────────────────────────────────────────── */}
        {/* pointer-events-none + overflow-hidden when drawer is open: prevents
            scroll and interaction behind the backdrop. */}
        <main
          className={`h-full min-h-0 flex-1 overflow-x-hidden bg-bg p-4 md:p-8 ${sidebarOpen ? "overflow-hidden pointer-events-none" : "overflow-y-auto"}`}
        >
          {/* Active filter chips — quick visibility + one-click removal. */}
          {activeChips.length > 0 && (
            <div className="mx-auto mb-6 flex w-full max-w-3xl flex-wrap gap-2">
              {activeChips.map((chip, i) => (
                <span
                  key={i}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface pr-1 pl-3 text-xs font-medium text-fg"
                >
                  {chip.label}
                  <button
                    onClick={chip.onRemove}
                    className="rounded-full p-1 text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
                    aria-label={`Remove filter: ${chip.label}`}
                  >
                    <X size={12} strokeWidth={2} aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Progress state for schedule generation */}
          {isGenerating && viewMode === "schedules" && (
            <div
              className="flex flex-col items-center justify-center gap-2 py-16 text-center"
              aria-live="polite"
            >
              <Spinner className="mb-4 size-8 text-accent" />
              <p className="text-base font-semibold text-fg">
                Building schedules…
              </p>
              <p className="text-sm text-muted">
                Checking ~{progressCount.toLocaleString()} combinations
              </p>
            </div>
          )}

          {/* Section results */}
          {viewMode === "sections" &&
            (isSearching ? (
              <div
                className="flex flex-col items-center justify-center gap-2 py-16 text-center"
                aria-live="polite"
              >
                <Spinner className="mb-4 size-8 text-accent" />
                <p className="text-base font-semibold text-fg">
                  Finding sections…
                </p>
              </div>
            ) : searchError ? (
              <ErrorState
                title="Couldn't load sections"
                onRetry={handleFindSections}
              >
                The server may be waking up. Give it a moment and try again.
              </ErrorState>
            ) : (
              <ClassResultsPanel
                results={sections}
                hasSearched={hasSearched}
                lockedClassNbrs={lockedClassNbrs}
                onLock={handleLock}
              />
            ))}

          {/* Generated schedule results */}
          {!isGenerating &&
            viewMode === "schedules" &&
            (generateError ? (
              <ErrorState
                title="Couldn't generate schedules"
                onRetry={handleGenerateSchedules}
              >
                The server may be waking up. Give it a moment and try again.
              </ErrorState>
            ) : (
              <GeneratedSchedulesPanel
                schedules={generatedSchedules}
                hasGenerated={hasGenerated}
                defaultSort={defaultSort}
                onLock={handleLock}
                lockedClassNbrs={lockedClassNbrs}
              />
            ))}
        </main>
      </div>
    </div>
  );
}

// ── Local layout pieces ───────────────────────────────────────────────────────
function Wordmark() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex size-7 items-center justify-center rounded-md bg-accent text-on-accent">
        <CalendarDays size={16} strokeWidth={2.25} aria-hidden="true" />
      </span>
      <span className="text-base font-semibold text-fg">Mustang Scheduler</span>
    </div>
  );
}

// Common region: a shared background groups related controls.
// rounded-xl (16) − p-3 (12) → inner controls use rounded-sm (4).
function SidebarGroup({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl bg-surface-2 p-3">
      <h2 className="text-sm font-semibold text-fg">{title}</h2>
      {children}
    </section>
  );
}
