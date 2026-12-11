const { createProfessorMatcher } = require("./professorMatch");

// Lazily builds a professor matcher from `load()` and keeps it for `ttlMs`.
// A failed reload keeps the previous matcher (and retries on the next call).
// Concurrent callers share one in-flight load.
function createProfessorCache({ load, ttlMs, now = Date.now }) {
  let matcher = null;
  let loadedAt = 0;
  let inFlight = null;

  async function refresh() {
    try {
      matcher = createProfessorMatcher(await load());
      loadedAt = now();
    } catch (err) {
      // Stale ratings beat no ratings; with nothing cached yet, surface the error.
      if (!matcher) throw err;
      console.error("Professor ratings reload failed; keeping previous data:", err.message);
    }
    return matcher;
  }

  function get() {
    if (matcher && now() - loadedAt < ttlMs) return Promise.resolve(matcher);
    if (!inFlight) inFlight = refresh().finally(() => { inFlight = null; });
    return inFlight;
  }

  return { get };
}

module.exports = { createProfessorCache };
