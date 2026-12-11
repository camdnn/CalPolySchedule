const { sectionsConflict, calcMeta, isTimed } = require("./sections");

// Scores closer than this are equal, so float noise from summing in a
// different order never decides a ranking.
const EPS = 1e-9;

const desc = (x, y) => (Math.abs(x - y) < EPS ? 0 : y - x);

// Negative when schedule `a` ranks above `b`.
const COMPARATORS = {
  rating: (a, b) => desc(a.score, b.score) || a.totalGap - b.totalGap,
  gaps: (a, b) => a.totalGap - b.totalGap || desc(a.score, b.score),
  days: (a, b) =>
    a.daysOnCampus - b.daysOnCampus || desc(a.score, b.score) || a.totalGap - b.totalGap,
};

const SORTS = Object.keys(COMPARATORS);

// How often (in search nodes) to check the clock.
const CLOCK_EVERY = 256;

// Every day a section has a timed meeting (with repeats).
function timedDays(section) {
  return section.meetings.filter(isTimed).flatMap((m) => [...m.days]);
}

// Finds the true top `k` conflict-free schedules for `sort`, picking one
// section from each group on top of the `locked` sections.
//
//   groups  sections to choose one from, per course component
//   locked  sections every schedule must include
//   sort    "rating" | "gaps" | "days"
//   score   section -> number; a schedule's score is the mean over its sections
//
// Branch and bound with a top-k list. Rating and days are pruned with real
// bounds (the best remaining score per group; days on campus never go down as
// sections are added). Gaps can't be bounded, since a new section can fill a
// gap, so that search tries the most compact section first, as a limited
// discrepancy search. If `budgetMs`
// runs out, returns the best found so far with `truncated: true`.
//
// Returns { schedules: [{ sections, score, daysOnCampus, totalGap }], truncated }.
function searchSchedules({
  groups,
  locked = [],
  sort,
  score,
  k = 15,
  budgetMs = 200,
  now = () => performance.now(),
}) {
  const compare = COMPARATORS[sort];
  if (!compare) throw new Error(`Unknown sort "${sort}"`);
  // The budget covers setup (conflict table) as well as the search itself.
  const deadline = now() + budgetMs;
  const none = { schedules: [], truncated: false };

  const size = locked.length + groups.length;
  if (size === 0) return none;
  for (let i = 0; i < locked.length; i++) {
    for (let j = i + 1; j < locked.length; j++) {
      if (sectionsConflict(locked[i], locked[j])) return none;
    }
  }

  const scoreOf = new Map();
  for (const s of [...locked, ...groups.flat()]) scoreOf.set(s, score(s));

  // Drop options that clash with a locked section, try higher-rated sections
  // first, and branch on the most constrained group first.
  const options = groups
    .map((g) =>
      g
        .filter((s) => !locked.some((l) => sectionsConflict(l, s)))
        .sort((a, b) => scoreOf.get(b) - scoreOf.get(a))
    )
    .sort((a, b) => a.length - b.length);
  if (options.some((g) => g.length === 0)) return none;

  const conflicts = new Map();
  const all = options.flat();
  for (const s of all) conflicts.set(s, new Set());
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (sectionsConflict(all[i], all[j])) {
        conflicts.get(all[i]).add(all[j]);
        conflicts.get(all[j]).add(all[i]);
      }
    }
  }

  // bestRest[i]: the highest score sum still possible from groups i onward.
  const bestRest = new Array(options.length + 1).fill(0);
  for (let i = options.length - 1; i >= 0; i--) {
    bestRest[i] = bestRest[i + 1] + scoreOf.get(options[i][0]);
  }

  const top = []; // best first, at most k
  let nodes = 0;
  let truncated = false;
  let limited = false; // a branch was skipped for lack of discrepancies
  const picked = [];

  const sameSchedule = (a, b) => a.sections.every((s, i) => s === b.sections[i]);

  function offer(candidate) {
    if (top.length === k && compare(candidate, top[k - 1]) >= 0) return;
    // Discrepancy search revisits leaves; a schedule enters the list once.
    if (top.some((t) => compare(candidate, t) === 0 && sameSchedule(candidate, t))) return;
    let at = top.length;
    while (at > 0 && compare(candidate, top[at - 1]) < 0) at--;
    top.splice(at, 0, candidate);
    if (top.length > k) top.pop();
  }

  // False when nothing below this node can make the top k.
  function promising(i, sum, days) {
    if (top.length < k) return true;
    const worst = top[k - 1];
    const bestScore = (sum + bestRest[i]) / size;
    if (sort === "rating") return bestScore >= worst.score - EPS;
    if (sort === "days") {
      if (days.size !== worst.daysOnCampus) return days.size < worst.daysOnCampus;
      return bestScore >= worst.score - EPS;
    }
    return true;
  }

  // `slack`: how many times this path may still take other than its first choice.
  function visit(i, sum, days, slack) {
    if (++nodes % CLOCK_EVERY === 0 && now() > deadline) truncated = true;
    if (truncated || !promising(i, sum, days)) return;

    if (i === options.length) {
      const sections = [...locked, ...picked];
      offer({ sections, score: sum / size, ...calcMeta(sections) });
      return;
    }

    let choices = options[i].filter((s) => !picked.some((p) => conflicts.get(p).has(s)));
    // Stable sorts keep the higher-rated-first order as the tiebreak.
    if (sort === "days") {
      const added = new Map(choices.map((s) => [s, timedDays(s).filter((d) => !days.has(d)).length]));
      choices.sort((a, b) => added.get(a) - added.get(b));
    } else if (sort === "gaps") {
      const gap = new Map(
        choices.map((s) => [s, calcMeta([...locked, ...picked, s]).totalGap])
      );
      choices.sort((a, b) => gap.get(a) - gap.get(b));
    }

    for (let j = 0; j < choices.length; j++) {
      const cost = j === 0 ? 0 : 1;
      if (cost > slack) { limited = true; break; }
      const s = choices[j];
      picked.push(s);
      visit(i + 1, sum + scoreOf.get(s), new Set([...days, ...timedDays(s)]), slack - cost);
      picked.pop();
      if (truncated) return;
    }
  }

  const lockedSum = locked.reduce((acc, s) => acc + scoreOf.get(s), 0);
  const lockedDays = new Set(locked.flatMap(timedDays));
  if (sort === "gaps") {
    // Limited discrepancy search: the compact-first order is only a guess, and
    // plain depth-first search would spend the budget under its first few
    // picks. Pass d allows d departures from that order anywhere on a path,
    // so good schedules in every part of the tree are reached early. The last
    // pass, with nothing limited, is a full search.
    for (let d = 0; ; d++) {
      limited = false;
      visit(0, lockedSum, lockedDays, d);
      if (truncated || !limited) break;
    }
  } else {
    visit(0, lockedSum, lockedDays, Infinity);
  }
  return { schedules: top, truncated };
}

module.exports = { searchSchedules, SORTS, COMPARATORS };
