# CalendarCreation.tsx

The main scheduler dashboard for Mustang Scheduler. Default-exports `Dashboard`, a single client component with no props — it owns all filter state and drives the two core workflows: searching for individual course sections, and generating conflict-free schedule combinations.

## Layout

- **Sidebar** (`<aside>`): term picker, course input, and every filter control. Fixed/drawer on mobile (`<768px`, toggled by a hamburger header), sticky full-height on desktop.
- **Main area** (`<main>`): active filter chips, then either the section results list or the generated schedule list, depending on `viewMode`.

## Data flow

| Endpoint | Trigger | Returns |
|---|---|---|
| `GET /api/terms` | on mount | list of terms; first row becomes the default `selectedTerm` |
| `GET /api/schedule?{params}` | "Find Sections" button | `ScheduleRowProps[]` — flat rows, rendered by `ClassResultsPanel` |
| `GET /api/generate?{params}` | "Generate Schedules" button | `GeneratedSchedule[]` — combinations, rendered by `GeneratedSchedulesPanel` |

`buildParams()` is the single source of truth for query params sent to both `/schedule` and `/generate`, so the two endpoints always see identical filter state. It always sends `term`, `courses`, `minRating`, `startTime`, `endTime`, and conditionally adds `openOnly`, `days`, `blockedTimes` (JSON-encoded `BlockedSlot[]`), and `lockedClassNbrs`.

Requests go through `fetchJson`, a thin `fetch` wrapper that throws on non-2xx responses with the response body as the error message.

## State

- **Term/courses**: `terms`, `selectedTerm`, `courses` (`CourseProps[]`), `currentCourse` (input box value).
- **Filters**: `minRating`, `openOnly`, `timeStart`/`timeEnd`, `preferredDays`, `gapPreference`, `daysMode` (`"balanced" | "minimize"`). Defaults live in the `DEFAULTS` constant so reset and chip logic stay in sync with it.
- **Blocked times**: `blockedSlots` (`BlockedSlot[]`, edited via `WeekBlockGrid`), `showBlockGrid` toggles the grid's visibility.
- **Locked sections**: `lockedSections` (`LockedSection[]`) — sections pinned via `handleLock`, fed back into both endpoints so results honor them.
- **Results**: `sections`/`hasSearched`/`isSearching` for the search flow, `generatedSchedules`/`hasGenerated`/`isGenerating`/`progressCount` for the generate flow. `viewMode` picks which result set is displayed.
- **Mobile UI**: `sidebarOpen`, opened by default under 768px and auto-closed after either action button is pressed.

## Notable behaviors

- **Course input**: typing + Enter adds one course; pasting a comma/newline-separated list (e.g. `"CSC 101, MATH 142"`) adds all of them via `handleCoursePaste`. Duplicate course numbers are ignored.
- **Locking**: `handleLock` toggles a section in/out of `lockedSections`, keyed by `class_nbr`; used by both result panels.
- **Active filter chips**: derived from current filter values vs. `DEFAULTS` — each chip's `onRemove` resets just that one filter.
- **Progress ticker**: while `isGenerating`, `progressCount` increments on a fake interval purely for perceived responsiveness — it does not reflect real backend progress.
- **`daysMode`** only affects the client-side default sort order passed to `GeneratedSchedulesPanel` (`"fewest-days"` vs `"rating"`) — it is not sent to the backend.

## Child components used

`ClassResultsPanel`, `GeneratedSchedulesPanel`, `WeekBlockGrid`, `LoadingStatus` (all in this directory), plus types from `../props/CaldendarProps.ts` and `../utils/termHelper.ts`.
