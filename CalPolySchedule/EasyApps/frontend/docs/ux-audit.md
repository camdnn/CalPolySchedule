# UX audit — Mustang Scheduler

Audited against `ux-rules.md` (behavior & psychology rules). Items are grouped by
screen. **Ticked** items were agreed in the design session and are implemented
on `ux/rules-pass`. **Unticked** items are proposals awaiting approval: tick to
approve, strike through (`~~ ~~`) to reject.

## Sidebar (term, courses, filters)

- [x] **Hick's law** — two near-equal action buttons ("Generate schedules" /
  "Find sections"). → Generate is the only primary action; sections moved to a
  results tab.
- [x] **Progressive disclosure / cognitive load** — ~12 controls visible at once.
  → Filters + Preferences folded into a collapsed **Refine** section with an
  active-filter count. Chips in the results keep active filters visible.
- [x] **Default effect** — min rating defaulted to 2.0, silently hiding low- and
  unrated professors. → Defaults to 0 ("Any").
- [x] **Tesler's law** — newest term auto-selected; a term saved from a previous
  visit is restored if still offered.
- [x] **Postel's law** — course input only upper-cased. → Accepts `csc1001`,
  ` Csc  1001 `, `CSC-1001`, comma/semicolon/newline lists; normalizes to
  `CSC 1001`; unparseable input gets an inline hint instead of a bogus chip.
- [ ] **Recognition over recall** — course codes must be typed from memory.
  → Autocomplete from a course list. *Needs a backend endpoint — follow-up.*
- [ ] **Touch targets (44×44)** — course remove ×, locked-section × and the
  "+" add button are ~22–40px. → Extend hit areas with a `::before` pseudo-element
  (negative inset), visuals unchanged.
- [ ] **Jakob's law** — "Reset filters" also clears locked sections, which users
  won't expect from the label. → Keep locks on reset (they have their own ×), or
  rename to "Reset all".

## Results — Schedules tab

- [x] **Doherty threshold** — spinner plus a fake "Checking ~N combinations"
  counter. → Skeleton cards shaped like the results; after 3s, "The server is
  waking up — this can take up to 30 seconds." The fake counter was removed.
- [x] **Peak-end rule** — "Copy all" flashed "Copied" for 1.5s. → A success card
  that stays (no timeout) with a pop-in check: "N class numbers copied — Next: paste them
  into your enrollment cart." Clipboard failure shows a manual fallback.
- [x] **Paradox of the active user / goal-gradient** — empty state before the
  first run. → 3-step checklist with a progress bar; step 1 is usually
  pre-completed by the auto-selected term.
- [ ] **Pareto** — copying class numbers is the task's finish line but sits
  behind a "Class numbers" toggle on every card. → Put a visible "Copy class
  numbers" button in each card header; keep the expandable list for viewing.
- [ ] **Hick's law** — 5 sort options + Compare in one toolbar; on mobile the
  sort group overflows sideways ("Early start" is cut off at 390px). → Show the
  2 most-used sorts (Best rating, Fewest days) and move the rest into a
  "More" menu, or use a single sort select on mobile.
- [ ] **Miller's law / cognitive load** — every card renders a full week grid,
  so 15+ schedules means a very long scroll. → Collapse cards to a summary + mini
  grid and expand on tap, or show the full grid only for the top 3.
- [ ] **Touch targets** — the lock (pin) button is ~22px. → `::before` hit area.

## Results — Sections tab

- [x] **Parkinson's law / fewer steps** — opening the tab runs the search; it
  only refetches when inputs changed. Stale results get a one-tap
  "Update results".
- [ ] **Touch targets** — per-section lock button is ~24px tall. → `::before`
  hit area.

## Mobile

- [x] **Fitts's law** — Generate closes the drawer and shows results; the guide
  has its own Generate button where the thumb already is.
- [x] **Recognition over recall** — header shows a tappable
  "Spring Semester 2027 · 2 courses" summary that reopens the drawer.
- [x] Drawer opens by default only on a first visit; returning users land on
  the guide with Generate ready.

## Motivation & memory

- [x] **Zeigarnik effect** — refresh used to wipe everything. → Term, courses,
  filters, blocked times and locks persist in localStorage; returning users see
  "Welcome back" with **Start fresh**.
- [ ] **Zeigarnik / peak-end** — no way to keep a schedule you like. → "Save"
  (star) a schedule; saved ones persist and show first on return.

## Theme

- [x] **Default effect / Jakob's law**: dark mode followed the OS setting with
  no way to switch. → A sun/moon toggle sits top-left (desktop: beside the
  wordmark; mobile: beside the menu button). Light is the default; the
  choice is remembered and applied before first paint.

## Contact widget

- [ ] **Touch targets** — close button is ~24px. → `::before` hit area.
- [ ] **Fitts / overlap** — the floating button covers the bottom-right of
  results (e.g. the Friday column of the last grid). → Add bottom padding to
  the results area equal to the button's footprint.

## Follow-ups (out of scope for this pass)

- Course autocomplete (needs a course-list endpoint).
- Calendar export (`.ics`) — needs real term start/end dates.
