const express = require("express");
const router = express.Router();
const { pool } = require("../db/index");
const { createProfessorCache } = require("../lib/professorCache");
const { groupMeetings, sectionPassesFilters } = require("../lib/sections");
const { createSectionScorer } = require("../lib/scoring");
const { searchSchedules, SORTS } = require("../lib/search");

// PolyRatings data changes only when the scraper runs; refresh hourly.
const professorCache = createProfessorCache({
  load: async () =>
    (await pool.query(
      `SELECT professor_name, overall_rating, num_evals, professor_key FROM professor_ratings`
    )).rows,
  ttlMs: 60 * 60 * 1000,
});

// Bayesian prior weight: a rating counts as if this many extra evals had all
// given the mean rating.
const PRIOR_WEIGHT = 5;
// Used only if ratings can't load, when every section is unrated anyway.
const FALLBACK_PRIOR = 3;
const SEARCH_BUDGET_MS = 200;
const MAX_SCHEDULES = 15;
// Caps the work one request can ask for (the search's setup is quadratic in
// the number of sections). Far above any real course load.
const MAX_COURSES = 10;

// 400 message for a bad term/courses query, or null when it's fine.
function invalidCourseQuery({ term, courses }) {
  if (!term || !courses) return "term and courses are required";
  if (courses.split(",").length > MAX_COURSES) return `at most ${MAX_COURSES} courses`;
  return null;
}

// ── Helpers ────────────────────────────────────────────────────────────────

// Parse JSON-encoded blocked time slots from query param
function parseBlockedSlots(raw) {
  // UI sends blocked slots as JSON in a query-string field.
  // Invalid payloads should not crash the endpoint.
  if (!raw) return [];
  try { return JSON.parse(raw); } catch { return []; }
}

// WHERE conditions + params for the term and courses (shared by /schedule and
// /generate). Time and day filters are applied per section in JS, so a section
// with several meetings is kept or dropped whole.
function buildConditions(term, courses) {
  // "CSC 101,MATH 142" -> [{subject:"CSC", catalog_nbr:"101"}, ...]
  const courseList = courses.split(",").map((c) => {
    const parts = c.trim().split(" ");
    return { subject: parts[0], catalog_nbr: parts[1] };
  });

  // Parameterized SQL pieces prevent injection.
  const conditions = ["t.term_code = $1"];
  const params = [term];
  const courseConditions = courseList.map((c) => {
    params.push(c.subject, c.catalog_nbr);
    return `(o.subject = $${params.length - 1} AND o.catalog_nbr = $${params.length})`;
  });
  conditions.push(`(${courseConditions.join(" OR ")})`);
  return { conditions, params };
}

const SELECT_COLS = `
  o.subject,
  o.catalog_nbr,
  o.descr,
  o.class_section,
  o.component,
  o.class_nbr,
  o.days,
  o.start_time,
  o.end_time,
  o.facility_descr  AS location,
  o.instructor_name,
  o.enrollment_available
`;

// Shared join for both endpoints: terms join scopes offerings by term code.
// Professor ratings are attached afterwards in JS (see attachRatings).
const FROM_JOIN = `
  FROM class_offerings o
  JOIN  terms t ON t.id = o.term_id
`;

// Adds overall_rating / num_evals / professor_key from the matched PolyRatings
// professor (all null when there is no confident match, or ratings are down).
// Also returns the prior for scoring: the mean rating across professors.
async function attachRatings(sections) {
  let matcher = null;
  try {
    matcher = await professorCache.get();
  } catch (err) {
    console.error("Professor ratings unavailable:", err.message);
  }
  const rated = sections.map((section) => {
    const p = matcher?.match(section.instructor_name) ?? null;
    return {
      ...section,
      overall_rating: p?.overall_rating ?? null,
      num_evals: p?.num_evals ?? null,
      professor_key: p?.professor_key ?? null,
    };
  });
  return { sections: rated, prior: matcher?.meanRating ?? FALLBACK_PRIOR };
}

// Loads the requested courses' sections (one per class_nbr, with all of its
// meetings), rated, with the user's filters applied.
async function loadSections(query) {
  const { term, courses, minRating, startTime, endTime, days, blockedTimes, openOnly } = query;
  const { conditions, params } = buildConditions(term, courses);
  const SQL = `
    SELECT ${SELECT_COLS}
    ${FROM_JOIN}
    WHERE ${conditions.join("\n      AND ")}
    ORDER BY o.subject, o.catalog_nbr, o.component, o.class_section, o.start_time;
  `;
  const result = await pool.query(SQL, params);
  const { sections, prior } = await attachRatings(groupMeetings(result.rows));

  const filters = { startTime, endTime, days, blocked: parseBlockedSlots(blockedTimes) };
  const min = minRating ? parseFloat(minRating) : null;
  const kept = sections.filter(
    (s) =>
      sectionPassesFilters(s, filters) &&
      // Keep unrated sections (null) so users are not over-filtered.
      (min === null || s.overall_rating === null || Number(s.overall_rating) >= min) &&
      // Hide sections with no available seats when openOnly is requested.
      (openOnly !== "true" || (s.enrollment_available !== null && s.enrollment_available > 0))
  );
  return { sections: kept, prior };
}

// Raw average of the rated sections, for display (null when none are rated).
function avgRating(sections) {
  const ratings = sections.map((s) => s.overall_rating).filter((r) => r !== null).map(Number);
  return ratings.length > 0 ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null;
}

// ── Routes ─────────────────────────────────────────────────────────────────

router.get("/terms", async (req, res) => {
  try {
    // Active terms are curated by scraper updates in the DB.
    const result = await pool.query(
      `SELECT term_code, term_name FROM terms WHERE is_active = true ORDER BY term_code DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Error fetching terms:", err);
    res.status(500).json({ error: "Failed to fetch terms", detail: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────
// GET /api/schedule
// Returns a flat list of matching sections, each with `meetings`.
// Supports: term, courses, minRating, startTime, endTime, days, blockedTimes,
//   openOnly
// ─────────────────────────────────────────────────────────────────
router.get("/schedule", async (req, res) => {
  try {
    const { startTime, endTime } = req.query;
    const invalid = invalidCourseQuery(req.query);
    if (invalid) return res.status(400).json({ error: invalid });
    if (startTime && endTime && startTime > endTime) {
      return res.status(400).json({ error: "startTime must be <= endTime" });
    }
    const { sections } = await loadSections(req.query);
    res.json(sections);
  } catch (err) {
    console.error("Error fetching schedule:", err);
    res.status(500).json({ error: "Failed to fetch schedule" });
  }
});

// ─────────────────────────────────────────────────────────────────
// GET /api/generate
// Returns the top conflict-free schedules for `sort`.
// Extra params: blockedTimes (JSON), lockedClassNbrs (CSV class numbers),
//   sort = rating (default) | gaps | days
// Response: { schedules: Array<{ sections, avgRating, daysOnCampus, totalGap }>,
//             truncated }   truncated: the search ran out of time budget
// ─────────────────────────────────────────────────────────────────
router.get("/generate", async (req, res) => {
  try {
    const started = performance.now();
    const { lockedClassNbrs, sort = "rating" } = req.query;
    const invalid = invalidCourseQuery(req.query);
    if (invalid) return res.status(400).json({ error: invalid });
    if (!SORTS.includes(sort)) {
      return res.status(400).json({ error: `sort must be one of: ${SORTS.join(", ")}` });
    }

    const { sections, prior } = await loadSections(req.query);
    const loaded = performance.now();

    // Locked sections are user-pinned and must appear in every result.
    const lockedNbrs = new Set((lockedClassNbrs || "").split(",").filter(Boolean).map(Number));
    const locked = sections.filter((s) => lockedNbrs.has(Number(s.class_nbr)));
    const componentKey = (s) => `${s.subject}|${s.catalog_nbr}|${s.component}`;
    const lockedKeys = new Set(locked.map(componentKey));

    // One group per course component not already covered by a lock:
    // "choose one section for this course component".
    const groupMap = new Map();
    for (const s of sections) {
      const key = componentKey(s);
      if (lockedKeys.has(key)) continue;
      if (!groupMap.has(key)) groupMap.set(key, []);
      groupMap.get(key).push(s);
    }

    const { schedules, truncated } = searchSchedules({
      groups: [...groupMap.values()],
      locked,
      sort,
      score: createSectionScorer({ prior, weight: PRIOR_WEIGHT }),
      k: MAX_SCHEDULES,
      budgetMs: SEARCH_BUDGET_MS,
    });

    if (process.env.DEBUG_GENERATE) {
      const done = performance.now();
      console.log(
        `[generate] sort=${sort} sections=${sections.length} groups=${groupMap.size} ` +
          `load=${(loaded - started).toFixed(0)}ms search=${(done - loaded).toFixed(0)}ms ` +
          `results=${schedules.length} truncated=${truncated}`
      );
    }

    res.json({
      schedules: schedules.map((s) => ({
        sections: s.sections,
        avgRating: avgRating(s.sections),
        daysOnCampus: s.daysOnCampus,
        totalGap: s.totalGap,
      })),
      truncated,
    });
  } catch (err) {
    console.error("Error generating schedules:", err);
    res.status(500).json({ error: "Failed to generate schedules" });
  }
});

module.exports = router;
