# CalendarCreation.tsx

The main scheduler dashboard for Mustang Scheduler. Default-exports `Dashboard`, a single client component with no props — it owns all filter state and drives the two core workflows: searching for individual course sections, and generating conflict-free schedule combinations.

## Layout

- **Sidebar** (`<aside>`): term picker and course input up front; filters and preferences sit in a collapsed **Refine** section (`refineOpen`) whose badge counts active filters. The footer holds the one primary action, **Generate schedules**. A `ThemeToggle` (light by default, see `../utils/theme.ts`) sits top-left: beside the wordmark on desktop, beside the menu button on mobile. Drawer on mobile (`<768px`, toggled by a hamburger header that also shows a tappable "term · N courses" summary), full-height column on desktop.
- **Main area** (`<main>`): an optional welcome-back banner, a **Schedules | Sections** tab bar, active filter chips, then the content: the `GettingStarted` checklist before there's anything to show, a `ResultsSkeleton` while loading, or the results panel for the current `viewMode`.

## Data flow

| Endpoint | Trigger | Returns |
|---|---|---|
| `GET /api/terms` | on mount | list of terms (newest first); `pickDefaultTerm` restores the saved term if still offered, else picks the first row |
| `GET /api/schedule?{params}` | opening the Sections tab (only if the query changed since the last search), or "Update results" | `ScheduleRowProps[]` — flat rows, rendered by `ClassResultsPanel` |
| `GET /api/generate?{params}` | "Generate Schedules" button | `GeneratedSchedule[]` — combinations, rendered by `GeneratedSchedulesPanel` |

`buildParams()` is the single source of truth for query params sent to both `/schedule` and `/generate`, so the two endpoints always see identical filter state. It always sends `term`, `courses`, `minRating`, `startTime`, `endTime`, and conditionally adds `openOnly`, `days`, `blockedTimes` (JSON-encoded `BlockedSlot[]`), and `lockedClassNbrs`.

Requests go through `fetchJson`, a thin `fetch` wrapper that throws on non-2xx responses with the response body as the error message.

## State

- **Term/courses**: `terms`, `selectedTerm`, `courses` (`CourseProps[]`), `currentCourse` (input box value), `courseError` (input couldn't be parsed).
- **Filters**: `minRating`, `openOnly`, `timeStart`/`timeEnd`, `preferredDays`, `gapPreference`, `daysMode` (`"balanced" | "minimize"`). Defaults come from `STATE_DEFAULTS` in `../utils/persistence.ts` (aliased `DEFAULTS`) so first visit, reset and chip logic agree; `minRating` defaults to 0 ("Any").
- **Blocked times**: `blockedSlots` (`BlockedSlot[]`, edited via `WeekBlockGrid`), `showBlockGrid` toggles the grid's visibility.
- **Locked sections**: `lockedSections` (`LockedSection[]`) — sections pinned via `handleLock`, fed back into both endpoints so results honor them.
- **Results**: `sections`/`hasSearched`/`isSearching`/`lastSectionsQuery` for the search flow, `generatedSchedules`/`hasGenerated`/`isGenerating` for the generate flow. `viewMode` (default `"schedules"`) picks which tab is shown.
- **Persistence**: on mount, `saved` is read once from localStorage (`loadSavedState`, which validates each field). Every change to term, courses, filters, blocked times or locks is written back. `showWelcomeBack` shows the banner when saved courses were restored; "Start fresh" clears everything except the term.
- **Mobile UI**: `sidebarOpen`, opened by default under 768px only on a first visit (no saved courses), and auto-closed when Generate is pressed.

## Notable behaviors

- **Course input**: messy input is normalized by `../utils/courseInput.ts` (`csc1001`, `CSC-1001` → `CSC 1001`). Enter adds one course; typing or pasting a comma/semicolon/newline-separated list adds all of them. Unparseable input shows an inline hint instead of being added. Duplicates are ignored.
- **Locking**: `handleLock` toggles a section in/out of `lockedSections`, keyed by `class_nbr`; used by both result panels.
- **Active filter chips**: derived from current filter values vs. `DEFAULTS` — each chip's `onRemove` resets just that one filter.
- **Loading**: `ResultsSkeleton` shows placeholder cards; after 3s it explains that the server may be waking up (free-tier cold start).
- **Stale sections**: if the inputs change after a section search, the Sections tab offers a one-tap "Update results".
- **`daysMode`** only affects the client-side default sort order passed to `GeneratedSchedulesPanel` (`"fewest-days"` vs `"rating"`) — it is not sent to the backend.

## Child components used

`ClassResultsPanel`, `GeneratedSchedulesPanel`, `GettingStarted`, `WeekBlockGrid`, `LoadingStatus` (all in this directory), `ResultsSkeleton` from `ui.tsx`, helpers from `../utils/courseInput.ts` and `../utils/persistence.ts`, plus types from `../props/CaldendarProps.ts` and `../utils/termHelper.ts`.
