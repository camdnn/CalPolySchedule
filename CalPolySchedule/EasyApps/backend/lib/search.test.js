const test = require("node:test");
const assert = require("node:assert/strict");
const { searchSchedules } = require("./search");

// A section with one meeting; `score` stands in for the Bayesian rating.
let nextNbr = 1;
function sec(days, start, end, score, course = "A") {
  const meeting = { days, start_time: start, end_time: end };
  return { class_nbr: nextNbr++, course, ...meeting, meetings: [meeting], score };
}
const byScore = (s) => s.score;
const nbrs = (schedule) => schedule.sections.map((s) => s.class_nbr);

test("rating sort returns conflict-free schedules, best average score first", () => {
  const a1 = sec("MWF", "09:00", "10:00", 4.0);
  const a2 = sec("MWF", "11:00", "12:00", 3.0);
  const b1 = sec("MWF", "09:00", "10:00", 3.9); // clashes with a1
  const b2 = sec("TR", "09:00", "10:00", 2.0);
  const { schedules, truncated } = searchSchedules({
    groups: [[a1, a2], [b1, b2]], sort: "rating", score: byScore,
  });
  assert.equal(truncated, false);
  assert.deepEqual(schedules.map(nbrs), [
    [a2.class_nbr, b1.class_nbr], // 3.45
    [a1.class_nbr, b2.class_nbr], // 3.0
    [a2.class_nbr, b2.class_nbr], // 2.5
  ]);
  assert.ok(Math.abs(schedules[0].score - 3.45) < 1e-9);
  // 10:00–11:00 free on each of M, W, F.
  assert.deepEqual(
    { daysOnCampus: schedules[0].daysOnCampus, totalGap: schedules[0].totalGap },
    { daysOnCampus: 3, totalGap: 180 }
  );
});

test("gaps sort puts the most compact schedule first, higher rating breaking ties", () => {
  const a = sec("MW", "09:00", "10:00", 3.0);
  const bTight = sec("MW", "10:00", "11:00", 2.0);
  const bTightBetter = sec("MW", "08:00", "09:00", 3.5);
  const bLoose = sec("MW", "13:00", "14:00", 4.0);
  const { schedules } = searchSchedules({
    groups: [[a], [bLoose, bTight, bTightBetter]], sort: "gaps", score: byScore,
  });
  assert.deepEqual(schedules.map((s) => s.sections[1].class_nbr), [
    bTightBetter.class_nbr, bTight.class_nbr, bLoose.class_nbr,
  ]);
});

test("days sort puts fewest days first, then higher rating, then fewer gaps", () => {
  const a = sec("MW", "09:00", "10:00", 3.0);
  const twoDaysLow = sec("MW", "10:00", "11:00", 2.0);
  const twoDaysGappy = sec("MW", "15:00", "16:00", 3.0);
  const twoDaysTight = sec("MW", "11:00", "12:00", 3.0);
  const fourDaysHigh = sec("TR", "09:00", "10:00", 4.0);
  const { schedules } = searchSchedules({
    groups: [[a], [fourDaysHigh, twoDaysLow, twoDaysGappy, twoDaysTight]], sort: "days", score: byScore,
  });
  assert.deepEqual(schedules.map((s) => s.sections[1].class_nbr), [
    twoDaysTight.class_nbr, twoDaysGappy.class_nbr, twoDaysLow.class_nbr, fourDaysHigh.class_nbr,
  ]);
});

test("rating ties are broken by fewer gaps", () => {
  const a = sec("MW", "09:00", "10:00", 3.0);
  const gappy = sec("MW", "14:00", "15:00", 3.0);
  const tight = sec("MW", "10:00", "11:00", 3.0);
  const { schedules } = searchSchedules({ groups: [[a], [gappy, tight]], sort: "rating", score: byScore });
  assert.deepEqual(schedules.map((s) => s.sections[1].class_nbr), [tight.class_nbr, gappy.class_nbr]);
});

test("locked sections are in every schedule and rule out options that clash with them", () => {
  const locked = sec("MWF", "09:00", "10:00", 1.0);
  const clash = sec("MWF", "09:30", "10:30", 4.0);
  const ok = sec("TR", "09:00", "10:00", 2.0);
  const { schedules } = searchSchedules({ groups: [[clash, ok]], locked: [locked], sort: "rating", score: byScore });
  assert.deepEqual(schedules.map(nbrs), [[locked.class_nbr, ok.class_nbr]]);
  assert.equal(schedules[0].score, 1.5);
});

test("locked sections that clash with each other give no schedules", () => {
  const a = sec("M", "09:00", "10:00", 3);
  const b = sec("M", "09:30", "10:30", 3);
  assert.deepEqual(searchSchedules({ groups: [], locked: [a, b], sort: "rating", score: byScore }).schedules, []);
});

test("returns at most k schedules", () => {
  const groups = [0, 1, 2].map((g) =>
    ["M", "T", "W", "R", "F"].map((d) => sec(d, `0${8 + g}:00`, `0${8 + g}:50`, Math.random() * 4))
  );
  const { schedules } = searchSchedules({ groups, sort: "rating", score: byScore, k: 7 });
  assert.equal(schedules.length, 7);
});

test("when the budget runs out it returns the best found so far, marked truncated", () => {
  // 10 groups of 10 non-clashing options: 10^10 schedules, far too many to try.
  const groups = Array.from({ length: 10 }, (_, g) =>
    Array.from({ length: 10 }, (_, i) => sec("MTWRF".slice(g % 5, g % 5 + 1), `${10 + i}:00`, `${10 + i}:05`, 2 + (i % 3) / 10 + g / 100))
  );
  let t = 0;
  const now = () => (t += 1); // every clock check costs 1 ms
  const { schedules, truncated } = searchSchedules({ groups, sort: "gaps", score: byScore, budgetMs: 50, now });
  assert.equal(truncated, true);
  assert.equal(schedules.length, 15);
});

test("regression: finds the best schedule even when it comes after the 100th valid one in input order", () => {
  // The old generator kept the first 100 valid schedules in input order, which
  // here all use a0..a8; the only great section is listed last.
  const hours = (h) => `${String(h).padStart(2, "0")}:00`;
  const A = Array.from({ length: 10 }, (_, i) => sec("M", hours(8 + i), hours(8 + i).replace(":00", ":50"), i === 9 ? 4 : 1));
  const B = Array.from({ length: 10 }, (_, i) => sec("T", hours(8 + i), hours(8 + i).replace(":00", ":50"), 2));
  const C = Array.from({ length: 10 }, (_, i) => sec("W", hours(8 + i), hours(8 + i).replace(":00", ":50"), 2));
  const { schedules } = searchSchedules({ groups: [A, B, C], sort: "rating", score: byScore });
  assert.ok(schedules.every((s) => s.sections.includes(A[9])));
});

// ── Randomized comparison against brute force ───────────────────────────────

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSection(rand) {
  const days = [..."MTWRF"].filter(() => rand() < 0.4).join("") || "M";
  const start = 8 * 60 + Math.floor(rand() * 16) * 30;
  const end = start + 50 + Math.floor(rand() * 3) * 30;
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  // Few distinct scores so ties (and tiebreakers) come up often.
  return sec(days, fmt(start), fmt(end), [2, 2.5, 3, 3.5, 4][Math.floor(rand() * 5)]);
}

function bruteForce(groups, locked, sort, k) {
  const { sectionsConflict, calcMeta } = require("./sections");
  const { COMPARATORS } = require("./search");
  const all = [];
  (function go(i, picked) {
    if (i === groups.length) {
      const sections = [...locked, ...picked];
      for (let x = 0; x < sections.length; x++)
        for (let y = x + 1; y < sections.length; y++)
          if (sectionsConflict(sections[x], sections[y])) return;
      const score = sections.reduce((a, s) => a + s.score, 0) / sections.length;
      all.push({ sections, score, ...calcMeta(sections) });
      return;
    }
    for (const s of groups[i]) go(i + 1, [...picked, s]);
  })(0, []);
  return all.sort(COMPARATORS[sort]).slice(0, k);
}

// Only the sort's own keys are compared: schedules that tie on all of them may
// come back in either order.
const SORT_KEYS = {
  rating: (s) => [Math.round(s.score * 1e6), s.totalGap],
  gaps: (s) => [s.totalGap, Math.round(s.score * 1e6)],
  days: (s) => [s.daysOnCampus, Math.round(s.score * 1e6), s.totalGap],
};
const keys = (list, sort) => list.map(SORT_KEYS[sort]);

test("matches brute force on random small inputs, for every sort", () => {
  const rand = mulberry32(2026);
  for (let trial = 0; trial < 300; trial++) {
    const groups = Array.from({ length: 1 + Math.floor(rand() * 4) }, () =>
      Array.from({ length: 1 + Math.floor(rand() * 5) }, () => randomSection(rand))
    );
    const locked = rand() < 0.3 ? [randomSection(rand)] : [];
    const k = 1 + Math.floor(rand() * 6);
    for (const sort of ["rating", "gaps", "days"]) {
      const { schedules, truncated } = searchSchedules({ groups, locked, sort, score: byScore, k, budgetMs: 1e9 });
      assert.equal(truncated, false);
      assert.deepEqual(keys(schedules, sort), keys(bruteForce(groups, locked, sort, k), sort), `trial ${trial}, sort ${sort}`);
    }
  }
});
