# CalPolySchedule

## Overview

CalPolySchedule is a web app that helps Cal Poly SLO students build a class schedule. A student enters the courses they need, such as `CSC 101, MATH 142`. The app then returns every matching section, or up to 15 complete schedules with no time conflicts, ranked by professor rating. It replaces a manual process: cross-checking the official class schedule against PolyRatings, the student-run professor review site, and working out which section times fit together.

**Main capabilities**

- Section search across the current term, filtered by time window, meeting days, blocked time slots, open seats, and minimum professor rating.
- Schedule generation that picks one section per course component (lecture, lab, activity) with no overlapping meetings.
- Locked sections: a student can pin a section they already want, and every generated schedule is built around it.
- A daily scraping pipeline that keeps class data and professor ratings in a PostgreSQL database.

**Most interesting technical challenge:** schedule generation is a combinatorial search. The number of possible schedules grows with the product of section counts per component. The backend uses a depth-first backtracking search that prunes conflicting picks early and stops after a fixed number of results, which keeps the response bounded no matter how many courses are requested (see [Design decisions](#design-decisions-and-tradeoffs)).

## Core functionality

| Capability | Input | Behavior | Observable result |
|---|---|---|---|
| **Term selection** | None (loads on page open) | `GET /api/terms` returns rows from `terms` where `is_active = true`, newest first. | The term picker defaults to the current scraped term. |
| **Section search** | Term, course list, filters | `GET /api/schedule` queries `class_offerings`, joins professor ratings, then filters in JavaScript. | A flat list of sections with time, location, instructor, rating, and open seats, sorted best-rated first. |
| **Schedule generation** | Same as search, plus locked class numbers | `GET /api/generate` groups sections by course component, then runs a backtracking search for conflict-free combinations. | Up to 15 schedule cards, each showing average rating, days on campus, and total gap minutes between classes. |
| **Blocked times** | Drag-selected cells on a weekly grid | Sent as JSON (`[{day, startMin, endMin}]`). Any section that overlaps a blocked slot is removed before searching. | Sections during work hours or other commitments never appear. |
| **Locked sections** | A "lock" click on any section | Locked class numbers are sent with each request. Each locked section starts every generated schedule, and its course component is not searched again. | Every generated schedule contains the pinned section. |
| **Client-side sorting and comparison** | Sort mode choice | `GeneratedSchedulesPanel` re-sorts the returned schedules by rating, compactness, fewest days, earliest start, or latest end. Two schedules can be compared side by side. | Reordering is instant and needs no new request. |
| **Copy class numbers** | Button on a schedule card | Copies one class number per line to the clipboard. | The student can paste the numbers into the registration system. |

**Terms used in this README**

- **Class number** (`class_nbr`): the registrar's unique ID for one section in one term.
- **Component**: the section type, such as `LEC`, `LAB`, or `ACT`. A course with a lecture and a lab has two components, and a schedule needs one section of each.
- **Term code**: Cal Poly's four-digit term ID, for example `2262` for Winter 2026.

The sign-in screen only asks for a name and saves it in `localStorage`. There is no authentication or server-side user state.

## System design

The system has four parts: a Scrapy scraper, a PostgreSQL database, an Express API, and a React single-page app. The database is the only shared state. The scraper writes to it, and the API only reads from it.

```mermaid
flowchart LR
    subgraph Ingest["Ingest (daily)"]
        S1["schedules.calpoly.edu"] --> SP["Scrapy spider<br/>class_offerings"]
        S2["PolyRatings API"] --> PL
        SP --> PL["ClassOfferingsPostgresPipeline"]
    end
    PL -->|"per-term atomic replace"| DB[("PostgreSQL<br/>terms · class_offerings<br/>professor_ratings · professor_tags")]
    DB -->|"read-only SQL"| API["Express API<br/>/api/terms · /api/schedule · /api/generate"]
    API -->|JSON| FE["React + Vite SPA"]
    FE -->|"query-string filters"| API
```

| Component | Location | Responsibility |
|---|---|---|
| **Class offerings spider** | [`scrapers/spiders/class_offerings_spider.py`](CalPolySchedule/EasyApps/scrapers/scrapers/spiders/class_offerings_spider.py) | Crawls the term homepage, then each college's subject list, then each subject's section table. Normalizes times to `HH:MM:SS`, skips cancelled sections, and computes open seats as `enrollment capacity − enrolled`. |
| **Ingest pipeline** | [`scrapers/pipelines.py`](CalPolySchedule/EasyApps/scrapers/scrapers/pipelines.py) | Buffers all scraped items in memory, then writes each term in one transaction. Removes terms that were not in the latest scrape. When a new term appears, it also refreshes professor ratings from PolyRatings. |
| **Database schema** | [`database/setup.sql`](CalPolySchedule/EasyApps/database/setup.sql) | Four tables. `class_offerings` references `terms`. `professor_ratings` is keyed by the PolyRatings professor UUID. |
| **API** | [`backend/routes/schedule.js`](CalPolySchedule/EasyApps/backend/routes/schedule.js) | Builds parameterized SQL, removes duplicate rows, applies filters, and runs the schedule search. Stateless apart from a shared `pg` connection pool ([`db/index.js`](CalPolySchedule/EasyApps/backend/db/index.js)). |
| **Frontend** | [`frontend/src/components/CalendarCreation.tsx`](CalPolySchedule/EasyApps/frontend/src/components/CalendarCreation.tsx) | Holds all filter state in React. `buildParams()` builds one query string, which both `/schedule` and `/generate` receive, so the two views always use the same filters. |

**Where state lives**

- **Persistent:** PostgreSQL only. `class_offerings` is replaced per term on each scrape. `professor_ratings` is upserted (insert or update) by `professor_key`, and `professor_tags` is deleted and reinserted for each professor.
- **Client:** filters, locked sections, and results are React state in `CalendarCreation.tsx`, plus the display name in `localStorage`. Reloading the page clears everything except the name.

**Deployment (as indicated by the code).** The Express server exposes `/health`, and its code comment says UptimeRobot calls it to keep a Render instance from spinning down. The frontend includes a function at [`functions/api/[[path]].js`](CalPolySchedule/EasyApps/frontend/functions/api/%5B%5Bpath%5D%5D.js) that forwards `/api/*` to `https://calpolyschedule.onrender.com`. The `functions/` directory and `[[path]]` naming follow the Cloudflare Pages Functions convention, so the frontend is probably hosted there; this is an inference.

## How it works

This walkthrough follows a single **Generate Schedules** request for `CSC 101` (lecture and lab) and `MATH 142`, from start to finish.

**1. The frontend builds the request.** The student selects Winter 2026, adds two courses, and keeps the default filters (minimum rating 2.0, 8:00 AM to 5:00 PM). `buildParams()` in `CalendarCreation.tsx` produces:

```
GET /api/generate?term=2262&courses=CSC+101%2CMATH+142&minRating=2&startTime=08%3A00&endTime=17%3A00
```

Optional parameters are added only when they are set: `openOnly=true`, `days=M,W,F`, `blockedTimes=[{"day":"F","startMin":720,"endMin":1020}]`, and `lockedClassNbrs=1002`. In development, Vite proxies `/api` to `localhost:3001`. In production, the Pages function forwards it to Render.

**2. Validation.** If `term` or `courses` is missing, the route returns `400 {"error":"term and courses are required"}`. A malformed `blockedTimes` JSON string is treated as "no blocked times" and does not cause an error.

**3. Parameterized SQL.** `buildConditions()` turns the course list into `(subject, catalog_nbr)` pairs and builds bound parameters:

```
["2262", "CSC", "101", "MATH", "142", "08:00", "17:00"]
```

If `days` is provided, it becomes the regular expression `^[MWF]+$`, so a section qualifies only if every one of its meeting days is allowed. The query left-joins `professor_ratings` by matching the professor's last name inside `instructor_name`.

**4. Cleanup in JavaScript.** Because the last-name join can match several professors, the route keeps one row per `class_nbr`: the row with the most evaluations. Then it removes sections below `minRating` (unrated sections are kept), sections that overlap a blocked slot, and, if `openOnly` is set, sections with no open seats.

**5. Grouping and search.** The remaining sections are grouped by `subject|catalog_nbr|component`, so each group means "choose one of these". Locked sections are placed in the starting schedule, and their groups are removed. `buildSchedules()` then searches depth-first. It adds a section only if it does not overlap anything already chosen, backtracks, and stops after 100 complete schedules.

**6. Scoring and response.** For each schedule, the route computes `avgRating` (the mean of the non-null section ratings), `daysOnCampus`, and `totalGap` (the minutes between consecutive classes on each day, added up across the week). It sorts by `avgRating` descending, with unrated schedules last, and returns the first 15.

The output below comes from running the real route against a stub database that returns six sample sections (two CSC 101 lectures, two CSC 101 labs, two MATH 142 lectures). The `sections` arrays are shortened to one line per section for readability:

```json
[
  {
    "sections": [
      "CSC 101 LEC 01 #1001 MWF 09:10-10:00",
      "CSC 101 LAB 03 #1003 MWF 10:10-11:00",
      "MATH 142 LEC 02 #2002 MTWR 13:10-14:00"
    ],
    "avgRating": 3.6,
    "daysOnCampus": 5,
    "totalGap": 290
  },
  {
    "sections": [
      "CSC 101 LEC 02 #1002 TR 10:10-11:30",
      "CSC 101 LAB 04 #1004 TR 12:10-13:30",
      "MATH 142 LEC 01 #2001 MTWR 09:10-10:00"
    ],
    "avgRating": 2.97,
    "daysOnCampus": 4,
    "totalGap": 100
  }
]
```

(Two of the four returned schedules are shown.) In the first schedule, MATH 142 section 02 has no rating, so `avgRating` averages only the two CSC sections. The server also logs the size of the search space and how long the search took:

```
[generate] groups=3 sizes=[2,2,2] solutions=4 searchMs=0.063
```

**7. Rendering.** `GeneratedSchedulesPanel` draws each result as a weekly grid. If the student chose "minimize days", the panel starts out sorted by `fewest-days` instead of `rating`. This is done entirely on the client.

**Error handling.** Each route catches database errors, logs them, and returns `500` with a generic message. The frontend's `fetchJson` throws on any non-2xx response, and the calling handler logs the error to the console and clears the loading state. The UI currently shows no error message to the user. There are no retries at the API level. On the ingest side, a failed scrape leaves the previous data in place (see below).

## Design decisions and tradeoffs

### 1. Bounded backtracking instead of exhaustive enumeration

- **Problem:** The number of possible schedules is the product of the section counts for each component. Five components with eight sections each already give 32,768 combinations.
- **Choice:** A depth-first search drops a partial schedule as soon as it contains a conflict, and stops after `limit = 100` complete schedules. The route sorts those 100 by rating and returns 15.
- **Benefit:** The work per request is bounded, and conflict pruning removes whole subtrees early. Locked sections shrink the search further, because their groups are removed and they are placed in the starting schedule.
- **Limitation:** The search stops at the first 100 valid schedules in SQL order (subject, catalog number, component, section), not the best 100. The returned "top 15" are the best of that sample, and a higher-rated combination later in the search order can be missed. A branch-and-bound search or a priority-ordered search would fix this, at the cost of more complexity.

### 2. Atomic, snapshot-style ingest

- **Problem:** A crawl makes hundreds of requests to an external site and can fail partway through. Writing rows as they arrive would leave a term half-updated.
- **Choice:** `ClassOfferingsPostgresPipeline` writes nothing while crawling. In `close_spider`, it deletes and reinserts each term's offerings inside one transaction, then removes terms that were not scraped. Professor ratings use the same pattern, and a failed refresh is logged while the existing ratings are kept.
- **Benefit:** The API never sees a partially loaded term. According to the code comment, the bulk write also replaces about 5,000 per-row round trips.
- **Limitation:** All items are held in memory until the crawl ends. Pruning old terms means the database holds only the terms from the latest scrape, so past terms cannot be browsed. Ratings refresh only when a new term code appears, unless the `polyratings` spider is run by hand.

### 3. Fuzzy last-name join for professor ratings, with deduplication in the app

- **Problem:** The class schedule and PolyRatings share no professor ID. The schedule lists a display name, and PolyRatings stores `"Last, First"`.
- **Choice:** The SQL join checks whether `LOWER(instructor_name)` contains the PolyRatings last name. The route then keeps the matched row with the highest `num_evals` for each `class_nbr`.
- **Benefit:** Most sections get a rating without a hand-maintained mapping table.
- **Limitation:** Two professors with the same last name can be confused, and the "most evaluations wins" rule is a heuristic. A `LIKE '%...%'` join cannot use a standard B-tree index. *Inference:* this was accepted because the database holds only one term of data.

### Other limitations worth discussing

- Each component group is searched independently, so a lecture can be paired with any lab of the same course. If the registrar requires specific lecture and lab pairings, those links are not modeled.
- The gap-preference slider is shown in the UI but is not sent to the backend.
- `avgRating` is a per-section mean, so a professor who teaches two sections in one schedule counts twice.

## Run locally

**Prerequisites**

- Node.js 22 (the version CI uses; the frontend build was also verified on Node 25)
- Python 3.13 with `scrapy`, `psycopg[binary]`, and `python-dotenv`
- A PostgreSQL database that **accepts SSL connections**. [`db/index.js`](CalPolySchedule/EasyApps/backend/db/index.js) always connects with `ssl: { rejectUnauthorized: false }`, so a default local Postgres without SSL will refuse the connection. A hosted database (for example Render, Neon, or Supabase) works as is. For a non-SSL local database, remove the `ssl` option.

**1. Create the schema**

```bash
psql "$DATABASE_URL" -f CalPolySchedule/EasyApps/database/setup.sql
# To reset later:
psql "$DATABASE_URL" -f CalPolySchedule/EasyApps/database/cleanup.sql
```

**2. Configure environment variables**

Both the scraper and the backend read `DATABASE_URL`. Each loads its own `.env` file, and both files are ignored by git.

```bash
echo 'DATABASE_URL=postgres://user:pass@host:5432/dbname' > CalPolySchedule/EasyApps/scrapers/.env
echo 'DATABASE_URL=postgres://user:pass@host:5432/dbname' > CalPolySchedule/EasyApps/backend/.env
```

The backend also accepts an optional `PORT` (default `3001`).

**3. Load data**

```bash
cd CalPolySchedule/EasyApps/scrapers
pip install scrapy "psycopg[binary]" python-dotenv
scrapy crawl class_offerings   # scrapes the current term; also loads PolyRatings on a new term
scrapy crawl polyratings       # optional: force a professor-ratings refresh
```

The first run on an empty database counts as a "new term", so professor ratings are loaded automatically.

**4. Start the backend and frontend**

```bash
# Terminal 1
cd CalPolySchedule/EasyApps/backend
npm install
npm start                      # http://localhost:3001

# Terminal 2
cd CalPolySchedule/EasyApps/frontend
npm install
npm run dev                    # http://localhost:5173, proxies /api to :3001
```

**Minimal demo:** open `http://localhost:5173`, enter any name, add `CSC 101` and `MATH 142`, then click **Generate Schedules**. You can also call the API directly:

```bash
curl 'http://localhost:3001/api/terms'
curl 'http://localhost:3001/api/generate?term=2262&courses=CSC%20101,MATH%20142'
```

Use a `term_code` that `/api/terms` returns. The database holds only the term from the latest scrape.

**Checks and tests**

The repository has no automated test suite (`npm test` in `backend/` is the npm placeholder and exits with an error). CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the following checks on every push:

```bash
cd CalPolySchedule/EasyApps/frontend && npm ci && npm run lint && npm run build
cd CalPolySchedule/EasyApps/backend  && node --check server.js && node --check routes/schedule.js && node --check db/index.js
```

**Scheduled scraping.** [`.github/workflows/scrape.yml`](.github/workflows/scrape.yml) runs `scrapy crawl class_offerings` daily at 06:00 UTC and can also be started manually from the Actions tab (`workflow_dispatch`). It needs a `DATABASE_URL` repository secret.

## Where to look in the code

- [`CalPolySchedule/EasyApps/backend/routes/schedule.js`](CalPolySchedule/EasyApps/backend/routes/schedule.js): the core of the project: parameterized query building, rating deduplication, interval-overlap checks, the bounded backtracking search, and schedule scoring.
- [`CalPolySchedule/EasyApps/scrapers/scrapers/pipelines.py`](CalPolySchedule/EasyApps/scrapers/scrapers/pipelines.py): transactional ingest, including per-term delete-and-insert, pruning of old terms, and keeping existing data when an external fetch fails.
- [`CalPolySchedule/EasyApps/scrapers/scrapers/spiders/class_offerings_spider.py`](CalPolySchedule/EasyApps/scrapers/scrapers/spiders/class_offerings_spider.py): a three-level crawl with fallbacks for inconsistent HTML, such as non-breaking spaces in times and rows that span several lines.
- [`CalPolySchedule/EasyApps/frontend/src/components/CalendarCreation.tsx`](CalPolySchedule/EasyApps/frontend/src/components/CalendarCreation.tsx): the dashboard's state model and the shared `buildParams()` query builder that keeps both API calls consistent. See also its notes in [`CalendarCreation.md`](CalPolySchedule/EasyApps/frontend/src/components/CalendarCreation.md).
- [`CalPolySchedule/EasyApps/frontend/src/components/GeneratedSchedulesPanel.tsx`](CalPolySchedule/EasyApps/frontend/src/components/GeneratedSchedulesPanel.tsx): client-side sort modes, side-by-side schedule comparison, and weekly grid rendering.
