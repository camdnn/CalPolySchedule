// Sections are ranked by a Bayesian average of their professor's rating, so a
// 4.0 from one eval doesn't outrank a 3.8 from a hundred. The UI still shows
// raw ratings; these scores only order schedules.

// Mean overall_rating across professors (the prior), or null with no data.
function meanRating(professors) {
  const ratings = professors
    .map((p) => p.overall_rating)
    .filter((r) => r !== null && r !== undefined)
    .map(Number);
  if (ratings.length === 0) return null;
  return ratings.reduce((a, b) => a + b, 0) / ratings.length;
}

// Returns section -> score: the rating shrunk toward `prior` as if `weight`
// extra evals had all given the prior. Unrated sections score the prior.
function createSectionScorer({ prior, weight }) {
  return (section) => {
    if (section.overall_rating === null || section.overall_rating === undefined) return prior;
    const n = Number(section.num_evals) || 0;
    return (n * Number(section.overall_rating) + weight * prior) / (n + weight);
  };
}

module.exports = { meanRating, createSectionScorer };
