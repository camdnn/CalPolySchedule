const test = require("node:test");
const assert = require("node:assert/strict");
const { createProfessorCache } = require("./professorCache");

const HOUR = 60 * 60 * 1000;
const clark = { professor_name: "Clark, Chris", professor_key: "k1", overall_rating: "3.9", num_evals: 40 };
const lathrop = { professor_name: "Lathrop, Amanda", professor_key: "k2", overall_rating: "3.1", num_evals: 12 };

function fakeClock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms) => { t += ms; } };
}

test("loads professors on first use and reuses them within the TTL", async () => {
  const clock = fakeClock();
  let loads = 0;
  const cache = createProfessorCache({
    load: async () => { loads++; return [clark]; },
    ttlMs: HOUR,
    now: clock.now,
  });

  assert.equal(loads, 0);
  const first = await cache.get();
  assert.equal(first.match("Chris Clark"), clark);

  clock.advance(HOUR - 1);
  await cache.get();
  assert.equal(loads, 1);
});

test("reloads once the TTL has passed", async () => {
  const clock = fakeClock();
  let data = [clark];
  const cache = createProfessorCache({ load: async () => data, ttlMs: HOUR, now: clock.now });

  await cache.get();
  data = [lathrop];
  clock.advance(HOUR);

  const fresh = await cache.get();
  assert.equal(fresh.match("Amanda Lathrop"), lathrop);
  assert.equal(fresh.match("Chris Clark"), null);
});

test("keeps the previous professors when a reload fails", async () => {
  const clock = fakeClock();
  let fail = false;
  const cache = createProfessorCache({
    load: async () => { if (fail) throw new Error("db down"); return [clark]; },
    ttlMs: HOUR,
    now: clock.now,
  });

  await cache.get();
  fail = true;
  clock.advance(HOUR);

  const stale = await cache.get();
  assert.equal(stale.match("Chris Clark"), clark);
});

test("concurrent callers share a single in-flight load", async () => {
  let loads = 0;
  const cache = createProfessorCache({
    load: async () => { loads++; await new Promise((r) => setImmediate(r)); return [clark]; },
    ttlMs: HOUR,
  });

  const [a, b] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(loads, 1);
  assert.equal(a, b);
});
