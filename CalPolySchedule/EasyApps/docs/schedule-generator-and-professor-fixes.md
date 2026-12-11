# Plan: schedule generator ranking, professor matching, lecture/lab linking

Agreed 2026-12-10.

## Problems found

- **Ranking is cut down twice.** `buildSchedules` stops at the first 100 valid schedules, in the order the DFS finds them (`backend/routes/schedule.js`). The backend sorts those 100 by average rating and returns 15. The frontend's "fewest gaps" and "fewest days" sorts (`GeneratedSchedulesPanel.tsx`) then reorder only those 15. So the true best schedule for a given sort is often never shown.
- **Wrong professor links.** `professor_ratings` is joined with `LOWER(instructor_name) LIKE '%' || last_name || '%'`, a substring match on last name only. The dedupe then keeps the match with the most `num_evals`. 1,048 of 1,615 distinct instructors (65%) match more than one professor. For example, "Colleen Marlow Buchanan" matches 16, including "Lee" (Co*lle*en) and "Ma".
  - Name formats: `class_offerings.instructor_name` is `First Middle Last`. `professor_ratings.professor_name` is `Last, First`, often with a nickname.
- **Lectures and labs are not linked.** Sections are grouped by `subject|catalog|component`, so any lab can be paired with any lecture. The stored data has no link field. The patterns seen differ by course:
  - **AERO 3320**: one lecture and many labs, so any lab is valid.
  - **ARCH 1102**: pairs sit next to each other by `class_nbr`.
  - **ARCH 2202**: lab S01 goes with lecture S13 (an offset of 12), linked only by instructor.

  No heuristic covers all three, so the link must be scraped from the source.
- **No backend tests.**

## Delivery order: three PRs

### PR 1: Professor matching
- Remove the `LIKE` join and the duplicate-row dedupe from both `/schedule` and `/generate`.
- New pure module, `backend/lib/professorMatch.js`:
  - Loads `professor_ratings` into memory, indexed by normalized last name.
  - The index reloads lazily after a 1-hour TTL. If a reload fails, it keeps the old index.
- The matching rule:
  - **Last name:** must match exactly, ignoring case, hyphens, accents and suffixes such as "Jr.".
  - **First name:** must also match. It can be a prefix of any given-name token ("Chris" ⊂ "Christian"), or a pair in a hand-curated table of about 40 common nicknames (Bob/Robert, Bill/William, Liz/Elizabeth, …).
  - **Ambiguous or no match:** the name is shown without a link and without a rating. A missing link is better than a wrong professor.
- **Refinements made during implementation:**
  - The surname may be a run of whole tokens in the middle of the name ("Colleen Marlow Buchanan" → "Marlow, Colleen"). Only tokens before the surname count as given names.
  - Candidates are ranked rather than all-or-nothing:
    - A surname at the end of the name beats one in the middle. This fixes "John Coleman Hampsey" tying with "Coleman, John".
    - Then: exact first given name > exact middle name > prefix or nickname.
    - A tie still gives no link.
  - Instructors stored as "Last, Initial" are reordered. An initial matches only when it is the *first* given name, never a middle initial.
  - About 6 professors appear twice under the same name on PolyRatings (for example "Bennett, Nolan" ×2). They tie, so they get no link.
- **Deferred to PR 2:** a one-row-per-`class_nbr` dedupe stays, to preserve existing behavior for the 44 multi-meeting sections. PR 2 should model a section's meetings properly.

### PR 2: Search and ranking
- Move `buildSchedules`, scoring, `calcMeta` and `sectionsConflict` into pure modules under `backend/lib/`.
- **Scoring:** a Bayesian average.
  - The prior is the mean rating across all professors, with a weight of about 5 evals.
  - Unrated sections count as the prior.
  - The UI still shows raw ratings.
- **The API:** `/generate?sort=rating|gaps|days` returns the true top 15 for that sort.
- **The search:** branch-and-bound with a top-K heap, trying higher-rated sections first.
  - Rating and days are pruned with real bounds. Days on campus never goes down as sections are added.
  - Gaps can't be bounded, because a new section can fill a gap, so it is searched compact-first within the budget.
  - **Budget:** about 200 ms of search, tuned with real 5-course cases. When the budget runs out, the response returns the best found so far with `truncated: true`.
- **Tiebreakers:**
  - rating → fewer gaps
  - gaps → higher rating
  - days → higher rating → fewer gaps
- **The response:** becomes `{ schedules, truncated }`. The frontend accepts both this and the old bare array for one release, because Pages and Render deploy separately. Remove the bare-array handling in a later cleanup.
- **The frontend:**
  - It refetches when the sort changes.
  - When results are truncated, it shows one line: "Searched as many combinations as we could; add filters or lock a section for guaranteed-best results."
- **Timing log:** the existing `[generate]` timing log stays, behind a `DEBUG_GENERATE` env flag.
- **Refinements made during implementation:**
  - There was no `[generate]` log on `main`, so one was added (load and search times, result count, `truncated`), behind `DEBUG_GENERATE`.
  - **Multi-meeting sections** (deferred from PR 1): rows that share a `class_nbr` become one section with a `meetings` array (`lib/sections.js`). The top-level `days`/`start_time`/`end_time` keep the first meeting for older clients. Conflicts, gaps, days on campus and the blocked-time filter look at every meeting. The time-window and day filters moved from SQL to JS so a section is kept or dropped whole; TBA meetings still fail them, as the old `NULL` comparisons did. The UI renders every meeting.
  - **Gaps search is a limited discrepancy search.** Plain compact-first DFS spent the budget under its first few picks: at the first level every section adds 0 gap, so the order there is barely guided. Pass *d* allows *d* departures from the compact-first order on a path, and the last pass is a full search. On 4 real 5-course cases (Spring 2027, 190–253 sections) the best gaps found in 200 ms went from 100/110/50/160 min to 70/60/50/80 min.
  - **Measured search times** (same cases): rating 2–18 ms and days 7–21 ms, both exhaustive (`truncated: false`). Gaps uses the full 200 ms and is always truncated. The budget stays at 200 ms.
  - "Early start" and "Late end" are not server sorts. They reorder the current results in the browser without a refetch. The server sorts keep the server's order, since it ranks by Bayesian scores the browser doesn't have.
  - The prior is the matcher's `meanRating`, falling back to 3.0 only when ratings can't load (when every section is unrated, so it doesn't matter).

### PR 3: Lecture/lab linking
- **Open fact:** how schedules.calpoly.edu shows which lab goes with which lecture. Investigate this first.
- **Scraper:** captures the link and stores it in a new `class_offerings.link_group` column.
  - The column comes from `database/migrations/001_link_group.sql` (idempotent `ADD COLUMN IF NOT EXISTS`), and `setup.sql` is updated to match.
  - **The user runs the migration on production before the new scraper deploys.**
- **Generator:** a group becomes "a lecture plus one of its labs". Courses without link data fall back to today's free pairing, with no guessing heuristics.
- **Locking:**
  - Locking a lab forces its lecture.
  - Locking a lecture limits the labs to that lecture's group.
  - Locking a lab and a lecture that don't go together returns a 400 with a clear message.

## Tests
- The backend uses `node:test` (no new dependencies, works with CommonJS), run by `npm test`.
- Unit tests cover the `lib/` modules: matcher, scoring, conflict, search.
- A randomized test compares the search against brute force on small inputs.
- A regression fixture covers the case where the best schedule comes after the 100th valid one found.
- No route-level tests with a mocked DB.
