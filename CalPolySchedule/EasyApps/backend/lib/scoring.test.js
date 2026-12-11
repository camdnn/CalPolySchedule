const test = require("node:test");
const assert = require("node:assert/strict");
const { createSectionScorer, meanRating } = require("./scoring");

test("a rating is pulled toward the prior in proportion to how few evals back it", () => {
  const score = createSectionScorer({ prior: 3, weight: 5 });
  // (5 * 3 + 5 * 4) / 10
  assert.equal(score({ overall_rating: "4.0", num_evals: 5 }), 3.5);
  // A perfect 4.0 from 1 eval ranks below a 3.8 from 95.
  const oneEval = score({ overall_rating: 4, num_evals: 1 });
  const manyEvals = score({ overall_rating: 3.8, num_evals: 95 });
  assert.ok(oneEval < manyEvals, `${oneEval} should be < ${manyEvals}`);
});

test("unrated sections score as the prior", () => {
  const score = createSectionScorer({ prior: 2.9, weight: 5 });
  assert.equal(score({ overall_rating: null, num_evals: null }), 2.9);
});

test("meanRating averages professors' overall ratings, skipping blanks", () => {
  assert.equal(meanRating([{ overall_rating: "3.0" }, { overall_rating: 2 }, { overall_rating: null }]), 2.5);
  assert.equal(meanRating([]), null);
});
