import { useState, useEffect, useCallback, useRef } from "react";
import { AnimatePresence, m } from "motion/react";
import { pickDefaultTerm, type Term } from "../utils/termHelper.ts";
import {
  parseGenerateResponse,
  serverSortFor,
  type GenerateResult,
  type ServerSort,
  type SortMode,
} from "../utils/generateResponse.ts";
import {
  isCourseList,
  normalizeCourse,
  parseCourseList,
} from "../utils/courseInput.ts";
import {
  STATE_DEFAULTS,
  clearSavedState,
  loadSavedState,
  saveState,
  type SavedState,
} from "../utils/persistence.ts";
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
import GettingStarted from "./GettingStarted.tsx";
import ThemeToggle from "./ThemeToggle.tsx";
import { FieldLabel, ErrorState, ResultsSkeleton, Spinner } from "./ui.tsx";
import { DURATION, EASE_OUT, move } from "../utils/motion.ts";
import {
  CalendarDays,
  ChevronDown,
  Menu,
  Pin,
  Plus,
  RotateCcw,
  SlidersHorizontal,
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

const DEFAULTS = STATE_DEFAULTS;

// localStorage can throw (privacy modes, quota); losing persistence must never
// break the page, so every access goes through these wrappers.
function readSaved(): SavedState | null {
  try {
    return loadSavedState(window.localStorage);
  } catch {
    return null;
  }
}
function writeSaved(state: SavedState) {
  try {
    saveState(window.localStorage, state);
  } catch {
    /* persistence is best-effort */
  }
}
function clearSaved() {
  try {
    clearSavedState(window.localStorage);
  } catch {
    /* persistence is best-effort */
  }
}

const newCourse = (number: string): CourseProps => ({
  id: Date.now().toString() + Math.random(),
  number,
});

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
  // Restored once on mount: a returning user picks up where they left off.
  const [saved] = useState(readSaved);
  const initial = saved ?? DEFAULTS;
  const [showWelcomeBack, setShowWelcomeBack] = useState(
    () => !!saved && saved.courses.length > 0,
  );

  // ── Term + courses ───────────────────────────────────────────────────────
  // `terms` loaded from backend; `selectedTerm` drives every schedule query.
  const [terms, setTerms] = useState<Term[]>([]);
  const [selectedTerm, setSelectedTerm] = useState<Term | null>(null);
  // User-requested courses, plus active input textbox value.
  const [courses, setCourses] = useState<CourseProps[]>(() =>
    initial.courses.map(newCourse),
  );
  const [currentCourse, setCurrentCourse] = useState("");
  const [courseError, setCourseError] = useState(false);

  // ── Filter sliders / toggles ─────────────────────────────────────────────
  const [minRating, setMinRating] = useState(initial.minRating);
  const [openOnly, setOpenOnly] = useState(initial.openOnly);
  const [timeStart, setTimeStart] = useState(initial.timeStart);
  const [timeEnd, setTimeEnd] = useState(initial.timeEnd);
  const [preferredDays, setPreferredDays] = useState<string[]>(
    initial.preferredDays,
  );
  const [gapPreference, setGapPreference] = useState(initial.gapPreference);
  const [daysMode, setDaysMode] = useState<"balanced" | "minimize">(
    initial.daysMode,
  );

  // ── Block grid ───────────────────────────────────────────────────────────
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>(
    initial.blockedSlots,
  );
  const [showBlockGrid, setShowBlockGrid] = useState(false);

  // ── Locked sections ──────────────────────────────────────────────────────
  const [lockedSections, setLockedSections] = useState<LockedSection[]>(
    initial.lockedSections,
  );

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
  const [generateTruncated, setGenerateTruncated] = useState(false);
  // Sort of the schedules view. Lives here, not in the panel, because a
  // server-ranked sort refetches (the server returns the true top results
  // for each sort) and the panel unmounts while generating.
  const [sortMode, setSortMode] = useState<SortMode>("rating");
  // The server sort the current results were ranked by.
  const [resultsSort, setResultsSort] = useState<ServerSort>("rating");
  // Refetching for a new sort: the current results stay up, dimmed.
  const [isResorting, setIsResorting] = useState(false);
  // Inputs of the last Generate, reused when only the sort changes.
  const [lastGenerateQuery, setLastGenerateQuery] = useState<string | null>(
    null,
  );
  // Only the latest /generate response is applied (sorts can change quickly).
  const generateRequest = useRef(0);
  // Query string of the last section search, so opening the Sections tab
  // only refetches when the inputs actually changed.
  const [lastSectionsQuery, setLastSectionsQuery] = useState<string | null>(
    null,
  );

  // Generated schedules are the main job; Sections is the browse tab.
  const [viewMode, setViewMode] = useState<ViewMode>("schedules");
  // Mobile drawer starts open only for a first visit, where the inputs are
  // the next step; a returning user lands on the guide with Generate ready.
  const [sidebarOpen, setSidebarOpen] = useState(
    () => window.innerWidth < 768 && initial.courses.length === 0,
  );
  // Filters and preferences are secondary: collapsed until asked for.
  const [refineOpen, setRefineOpen] = useState(false);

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
        setSelectedTerm(pickDefaultTerm(mapped, initial.termCode));
      })
      .catch((e) => {
        console.error("Failed to load terms:", e);
        setTermsError(true);
      });
    // initial.termCode is read once; later term picks don't re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(loadTerms, [loadTerms]);

  // ── Persist on every change ──────────────────────────────────────────────
  // Until terms load, keep the saved term code rather than overwriting it.
  const termCodeToSave = selectedTerm?.code ?? initial.termCode;
  useEffect(() => {
    writeSaved({
      termCode: termCodeToSave,
      courses: courses.map((c) => c.number),
      minRating,
      openOnly,
      timeStart,
      timeEnd,
      preferredDays,
      gapPreference,
      daysMode,
      blockedSlots,
      lockedSections,
    });
  }, [
    termCodeToSave,
    courses,
    minRating,
    openOnly,
    timeStart,
    timeEnd,
    preferredDays,
    gapPreference,
    daysMode,
    blockedSlots,
    lockedSections,
  ]);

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
  // /api/schedule ignores locks, so they're left out of the query used to
  // decide whether section results are stale.
  const sectionsQuery = () => {
    const params = buildParams();
    params.delete("lockedClassNbrs");
    return params.toString();
  };

  const handleFindSections = async () => {
    if (!selectedTerm || courses.length === 0) return;
    const query = sectionsQuery();
    setIsSearching(true);
    setSearchError(false);
    try {
      const rows = await fetchJson<ScheduleRowProps[]>(
        `/api/schedule?${query}`,
      );
      setSections(rows);
      setHasSearched(true);
      setLastSectionsQuery(query);
    } catch (e) {
      console.error("Find sections failed:", e);
      setSearchError(true);
    } finally {
      setIsSearching(false);
    }
  };

  // ── Generate Schedules ────────────────────────────────────────────────────
  // Fetches the top conflict-free schedules for one sort, computed server-side.
  const fetchSchedules = async (query: string, sort: ServerSort) => {
    const request = ++generateRequest.current;
    const params = new URLSearchParams(query);
    params.set("sort", sort);
    const body = await fetchJson<GenerateResult | GeneratedSchedule[]>(
      `/api/generate?${params}`,
    );
    if (request !== generateRequest.current) return; // superseded
    const { schedules, truncated } = parseGenerateResponse(body);
    setGeneratedSchedules(schedules);
    setGenerateTruncated(truncated);
    setResultsSort(sort);
    setHasGenerated(true);
  };

  const handleGenerateSchedules = async () => {
    if (!selectedTerm || courses.length === 0) return;
    setSidebarOpen(false); // auto-close drawer on mobile
    setIsGenerating(true);
    setIsResorting(false);
    setGenerateError(false);
    setViewMode("schedules");
    // New results start on the sort the "Days on campus" preference implies.
    setSortMode(defaultSort);
    const query = buildParams().toString();
    setLastGenerateQuery(query);
    try {
      await fetchSchedules(query, serverSortFor(defaultSort) ?? "rating");
    } catch (e) {
      console.error("Generate failed:", e);
      setGenerateError(true);
    } finally {
      setIsGenerating(false);
    }
  };

  // Server-ranked sorts refetch the true top results for that sort, using the
  // inputs of the last Generate. Early start / late end reorder in the panel.
  const handleSortChange = async (mode: SortMode) => {
    setSortMode(mode);
    const sort = serverSortFor(mode);
    if (!sort || lastGenerateQuery === null) return;
    if (sort === resultsSort) {
      // Back to the sort already showing: drop any refetch still in flight.
      generateRequest.current++;
      setIsResorting(false);
      return;
    }
    setIsResorting(true);
    const pending = fetchSchedules(lastGenerateQuery, sort);
    const request = generateRequest.current;
    try {
      await pending;
    } catch (e) {
      if (request !== generateRequest.current) return;
      console.error("Re-sort failed:", e);
      setGenerateError(true);
    } finally {
      if (request === generateRequest.current) setIsResorting(false);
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
  // Accepts messy input ("csc1001", "CSC-1001") and stores "CSC 1001";
  // duplicates are ignored.
  const addCourses = (numbers: string[]) => {
    if (numbers.length === 0) return;
    setCourses((prev) => {
      const existing = new Set(prev.map((c) => c.number));
      const fresh = numbers.filter((n) => !existing.has(n)).map(newCourse);
      return fresh.length ? [...prev, ...fresh] : prev;
    });
  };

  // Adds whatever course codes `text` holds (one, or a list). Unparseable
  // text stays in the box with an inline hint instead of becoming a chip.
  const submitCourseText = (text: string) => {
    const numbers = isCourseList(text)
      ? parseCourseList(text)
      : [normalizeCourse(text)].filter((n): n is string => n !== null);
    if (numbers.length === 0) {
      setCurrentCourse(text);
      setCourseError(true);
      return;
    }
    addCourses(numbers);
    setCurrentCourse("");
    setCourseError(false);
  };

  const handleCourseAdd = () => {
    if (currentCourse.trim()) submitCourseText(currentCourse.trim());
  };

  // Multi-paste: "CSC 1001, MATH 1261\nCPE 2010" → several courses at once.
  const handleCoursePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (!isCourseList(text)) return;
    e.preventDefault();
    submitCourseText(text);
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

  // "Start fresh" from the welcome-back hint: forget everything, keep the
  // current term so the user isn't sent back to step one.
  const startFresh = () => {
    resetFilters();
    setCourses([]);
    setGeneratedSchedules([]);
    setHasGenerated(false);
    setSections([]);
    setHasSearched(false);
    setLastSectionsQuery(null);
    setShowWelcomeBack(false);
    clearSaved();
  };

  // Sections tab: browsing runs the search itself, refetching only when the
  // term, courses or filters changed since the last search.
  const openSectionsTab = () => {
    setViewMode("sections");
    if (canSearch && !isSearching && sectionsQuery() !== lastSectionsQuery) {
      handleFindSections();
    }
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
  // Locked sections are shown in the "What" group, so they don't count here.
  const refineCount = activeChips.length - (lockedSections.length > 0 ? 1 : 0);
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
    `rounded-sm px-3 py-2 text-sm font-medium transition cursor-pointer ${
      on ? "bg-accent-tint text-accent-ink" : "text-fg hover:bg-surface"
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
        <ThemeToggle />
        {/* Summary of what's entered; tap to edit. Recognition over recall. */}
        {selectedTerm && courses.length > 0 && !sidebarOpen ? (
          <button
            onClick={() => setSidebarOpen(true)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-sm text-fg hover:bg-surface-2 cursor-pointer"
            aria-label={`Edit ${selectedTerm.display}, ${courses.length} course${courses.length !== 1 ? "s" : ""}`}
          >
            <span className="truncate font-semibold">{selectedTerm.display}</span>
            <span className="text-muted">·</span>
            <span className="flex-shrink-0 text-muted">
              {courses.length} course{courses.length !== 1 ? "s" : ""}
            </span>
          </button>
        ) : (
          <Wordmark />
        )}
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* ── Sidebar backdrop (mobile only) ───────────────────────────── */}
        {sidebarOpen && (
          <div
            className="fade-in fixed inset-x-0 top-14 bottom-0 z-30 bg-scrim md:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* ── Sidebar ──────────────────────────────────────────────────── */}
        {/* Mobile: drawer below the 56px header. Desktop: full-height column.
            Groups scroll internally; the action footer never moves. */}
        <aside
          className={`fixed md:static top-14 bottom-0 md:h-full left-0 z-40 flex w-80 flex-shrink-0 flex-col border-r border-line bg-surface transform transition-transform duration-250 ease-out md:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
            <div className="hidden items-center justify-between pt-1 pl-2 md:flex">
              <Wordmark />
              <ThemeToggle />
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
                    onChange={(e) => {
                      setCurrentCourse(e.target.value);
                      setCourseError(false);
                    }}
                    onKeyDown={(e) => e.key === "Enter" && handleCourseAdd()}
                    onPaste={handleCoursePaste}
                    placeholder="e.g. CSC 1001"
                    aria-invalid={courseError}
                    aria-describedby="course-hint"
                    autoCapitalize="characters"
                    autoComplete="off"
                    className={`flex-1 ${inputCls} ${courseError ? "border-danger" : ""}`}
                  />
                  <button
                    onClick={handleCourseAdd}
                    aria-label="Add course"
                    className="rounded-sm border border-line bg-surface px-3 text-fg hover:bg-surface-2 cursor-pointer"
                  >
                    <Plus size={16} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
                <p
                  id="course-hint"
                  className={`text-xs ${courseError ? "text-danger" : "text-muted"}`}
                >
                  {courseError
                    ? "Use a subject and number, like CSC 1001."
                    : 'Paste "CSC 1001, MATH 1261" to add several at once.'}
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

            {/* ── Refine: filters + preferences, collapsed by default ── */}
            {/* Progressive disclosure: most users only need term + courses.
                The count and the chips in the results keep active filters
                visible while this is closed. */}
            <button
              onClick={() => setRefineOpen((v) => !v)}
              aria-expanded={refineOpen}
              aria-controls="refine-panel"
              className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-sm font-semibold text-fg hover:bg-surface-2 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />
                Refine
                {refineCount > 0 && (
                  <span className="rounded-full bg-accent-tint px-2 text-xs font-semibold text-accent-ink">
                    {refineCount}
                  </span>
                )}
              </span>
              <ChevronDown
                size={16}
                strokeWidth={2}
                aria-hidden="true"
                className={`text-muted transition-transform duration-200 ${refineOpen ? "rotate-180" : ""}`}
              />
            </button>
            {refineOpen && (
              <div id="refine-panel" className="reveal flex flex-col gap-4">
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
                  data-press="off"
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
                      className={`transition-transform duration-200 ${showBlockGrid ? "rotate-180" : ""}`}
                    />
                  </button>
                  {showBlockGrid && (
                    <div className="reveal">
                      <WeekBlockGrid
                        value={blockedSlots}
                        onChange={setBlockedSlots}
                      />
                    </div>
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

                {/* Sets the sort new generated schedules start on. */}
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
                        data-press="off"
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
            )}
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
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted">
                {canSearch
                  ? ""
                  : !selectedTerm && terms.length === 0 && !termsError
                    ? "Loading terms…"
                    : !selectedTerm
                      ? "Pick a term"
                      : "Add a course to start"}
              </p>
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-muted hover:bg-surface-2 hover:text-fg cursor-pointer"
              >
                <RotateCcw size={12} strokeWidth={2} aria-hidden="true" />
                Reset filters
              </button>
            </div>
            {/* Independent student project: state it plainly so users and
                URL-filter reviewers don't read the domain as impersonation. */}
            <p className="text-[11px] leading-snug text-muted">
              Independent student project. Not affiliated with or endorsed by
              Cal Poly.
            </p>
          </div>
        </aside>

        {/* ── Main area ────────────────────────────────────────────────── */}
        {/* pointer-events-none + overflow-hidden when drawer is open: prevents
            scroll and interaction behind the backdrop. */}
        <main
          className={`relative h-full min-h-0 flex-1 overflow-x-hidden bg-bg p-4 md:p-8 ${sidebarOpen ? "overflow-hidden pointer-events-none" : "overflow-y-auto"}`}
        >
          {/* Returning visitor: their work was restored. */}
          {showWelcomeBack && (
            <div
              role="status"
              className="mx-auto mb-4 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2 rounded-xl bg-accent-tint px-4 py-2"
            >
              <p className="text-sm text-accent-ink">
                <span className="font-semibold">Welcome back.</span> Your
                courses and filters are where you left them.
              </p>
              <div className="flex items-center gap-1">
                <button
                  onClick={startFresh}
                  className="min-h-11 rounded-md px-3 text-sm font-medium text-accent-ink hover:bg-surface cursor-pointer"
                >
                  Start fresh
                </button>
                <button
                  onClick={() => setShowWelcomeBack(false)}
                  aria-label="Dismiss"
                  className="flex size-11 items-center justify-center rounded-md text-accent-ink hover:bg-surface cursor-pointer"
                >
                  <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Results tabs: schedules are the main job, sections the browse. */}
          <div
            role="tablist"
            aria-label="Results"
            className="mx-auto mb-4 flex w-full max-w-3xl gap-1 border-b border-line"
          >
            {(
              [
                ["schedules", "Schedules", () => setViewMode("schedules")],
                ["sections", "Sections", openSectionsTab],
              ] as const
            ).map(([mode, label, onSelect]) => (
              <button
                key={mode}
                role="tab"
                aria-selected={viewMode === mode}
                onClick={onSelect}
                className={`relative min-h-11 px-4 text-sm font-medium transition cursor-pointer ${
                  viewMode === mode ? "text-fg" : "text-muted hover:text-fg"
                }`}
              >
                {label}
                {/* One shared underline slides to the selected tab. */}
                {viewMode === mode && (
                  <m.span
                    layoutId="results-tab-underline"
                    transition={{ ...move, duration: DURATION.base }}
                    className="absolute inset-x-0 -bottom-px h-0.5 bg-accent"
                  />
                )}
              </button>
            ))}
          </div>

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

          {/* Switching tabs crossfades (with a slight blur) and the new view
              takes its place immediately. Keyed on the tab only, so loading →
              results inside one tab doesn't crossfade. */}
          <AnimatePresence mode="popLayout" initial={false}>
            <m.div
              key={viewMode}
              initial={{ opacity: 0, filter: "blur(2px)" }}
              // Clear the filter once settled: any filter (even blur(0px))
              // makes this the containing block for fixed descendants.
              animate={{
                opacity: 1,
                filter: "blur(0px)",
                transitionEnd: { filter: "none" },
              }}
              exit={{ opacity: 0, filter: "blur(2px)" }}
              transition={{ duration: DURATION.base, ease: EASE_OUT }}
            >
          {/* Before there's anything to show: the steps, with progress. */}
          {(!canSearch || (viewMode === "schedules" && !hasGenerated)) &&
          !isGenerating &&
          !generateError ? (
            <GettingStarted
              term={selectedTerm?.display ?? null}
              termsLoading={terms.length === 0 && !termsError}
              courseCount={courses.length}
              onGenerate={handleGenerateSchedules}
              onAddCourses={() => {
                setSidebarOpen(true);
                document.getElementById("course-input")?.focus();
              }}
            />
          ) : viewMode === "schedules" ? (
            isGenerating ? (
              <ResultsSkeleton label="Building schedules…" />
            ) : generateError ? (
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
                sortMode={sortMode}
                onSortChange={handleSortChange}
                truncated={generateTruncated}
                busy={isResorting}
                onLock={handleLock}
                lockedClassNbrs={lockedClassNbrs}
              />
            )
          ) : isSearching ? (
            <ResultsSkeleton label="Finding sections…" />
          ) : searchError ? (
            <ErrorState
              title="Couldn't load sections"
              onRetry={handleFindSections}
            >
              The server may be waking up. Give it a moment and try again.
            </ErrorState>
          ) : (
            <>
              {/* Inputs changed since this search: offer a one-tap refresh. */}
              {hasSearched && sectionsQuery() !== lastSectionsQuery && (
                <div className="mx-auto mb-4 flex w-full max-w-3xl items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2">
                  <p className="text-sm text-muted">
                    Your courses or filters changed.
                  </p>
                  <button
                    onClick={handleFindSections}
                    className="min-h-11 rounded-md px-3 text-sm font-semibold text-accent-ink hover:bg-surface-2 cursor-pointer"
                  >
                    Update results
                  </button>
                </div>
              )}
              <ClassResultsPanel
                results={sections}
              hasSearched={hasSearched}
                lockedClassNbrs={lockedClassNbrs}
                onLock={handleLock}
              />
            </>
          )}
            </m.div>
          </AnimatePresence>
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
