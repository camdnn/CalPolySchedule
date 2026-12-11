const test = require("node:test");
const assert = require("node:assert/strict");
const { createProfessorMatcher } = require("./professorMatch");

let nextId = 1;
const prof = (professor_name) => ({
  professor_name,
  professor_key: `key-${nextId++}`,
  overall_rating: "3.50",
  num_evals: 10,
});

test("matches an instructor to the professor with the same first and last name", () => {
  const clark = prof("Clark, Chris");
  const matcher = createProfessorMatcher([prof("Lathrop, Amanda"), clark]);

  assert.equal(matcher.match("Chris Clark"), clark);
});

test("matches surnames as whole name tokens, never as substrings", () => {
  const colleen = prof("Marlow, Colleen");
  const matcher = createProfessorMatcher([
    prof("Lee, Jess"), prof("Ma, Rachel"), prof("Han, Khin"), prof("Chan, Lauren"),
    prof("Marlow, Mike"), colleen,
  ]);

  assert.equal(matcher.match("Colleen Marlow Buchanan"), colleen);
});

test("accepts a PolyRatings first name that is a shortened form of a given name", () => {
  const chris = prof("Anderson, Chris");
  const matcher = createProfessorMatcher([prof("Anderson, Eric"), chris]);

  assert.equal(matcher.match("Christian Sean Anderson"), chris);
});

test("prefers an exact first-name match over a shortened one", () => {
  const christian = prof("Anderson, Christian");
  const matcher = createProfessorMatcher([prof("Anderson, Chris"), christian]);

  assert.equal(matcher.match("Christian Sean Anderson"), christian);
});

test("accepts common nicknames that are not prefixes of the given name", () => {
  const bob = prof("Smith, Bob");
  const bill = prof("Turner, Bill");
  const matcher = createProfessorMatcher([bob, bill, prof("Smith, Ken")]);

  assert.equal(matcher.match("Robert Allen Smith"), bob);
  assert.equal(matcher.match("William J. Turner"), bill);
});

test("ignores accents, hyphens, punctuation and generational suffixes", () => {
  const navarro = prof("Navarro Jr., Jose");
  const courtney = prof("Jacquelyn-Jones, Courtney");
  const matcher = createProfessorMatcher([navarro, courtney, prof("Jones, Terry")]);

  assert.equal(matcher.match("José Alfredo Navarro Jr."), navarro);
  assert.equal(matcher.match("Courtney Jacquelyn Jones Roberts"), courtney);
});

test("returns null when more than one professor fits equally well", () => {
  const matcher = createProfessorMatcher([prof("Jones, Brian"), prof("Jones, Brian")]);

  assert.equal(matcher.match("Brian Thomas Jones"), null);
});

test("returns null when only the surname matches", () => {
  const matcher = createProfessorMatcher([prof("Jones, Terry"), prof("Thomas, Leah")]);

  assert.equal(matcher.match("Brian Thomas Jones"), null);
});

test("returns null for unknown or missing instructor names", () => {
  const matcher = createProfessorMatcher([prof("Clark, Chris")]);

  assert.equal(matcher.match("Maria Gerveni"), null);
  assert.equal(matcher.match(null), null);
  assert.equal(matcher.match(""), null);
});

test("only treats names before the surname as given names", () => {
  const matcher = createProfessorMatcher([prof("Jones, Robert")]);

  assert.equal(matcher.match("Courtney Jacquelyn-Jones Roberts"), null);
});

test("prefers the final surname when a middle name is someone else's surname", () => {
  const hampsey = prof("Hampsey, John");
  const matcher = createProfessorMatcher([prof("Coleman, John"), hampsey]);

  assert.equal(matcher.match("John Coleman Hampsey"), hampsey);
});

test("prefers a match on the first given name over a middle name", () => {
  const dwight = prof("Brown, Dwight");
  const matcher = createProfessorMatcher([prof("Brown, Kenneth"), dwight]);

  assert.equal(matcher.match("Dwight Kenneth Brown"), dwight);
});

test("knows nicknames seen in Cal Poly data", () => {
  const dave = prof("Amos, Dave");
  const sandy = prof("Stannard, Sandy");
  const nikki = prof("Buck, Nikki");
  const matcher = createProfessorMatcher([dave, sandy, nikki]);

  assert.equal(matcher.match("David Amos"), dave);
  assert.equal(matcher.match("Sandra J. Stannard"), sandy);
  assert.equal(matcher.match("Nicole Veronica Buck"), nikki);
});

test("handles instructors listed as 'Last, Initial'", () => {
  const bruellman = prof("Bruellman, Rachel");
  const matcher = createProfessorMatcher([bruellman]);

  assert.equal(matcher.match("Bruellman, R"), bruellman);
});

test("never matches on a middle initial alone", () => {
  const matcher = createProfessorMatcher([prof("Harris, Robert")]);

  assert.equal(matcher.match("Kenneth R. Harris"), null);
});

test("exposes the mean rating across all professors, the prior for schedule scoring", () => {
  const matcher = createProfessorMatcher([
    { ...prof("Clark, Chris"), overall_rating: "3.00" },
    { ...prof("Lathrop, Amanda"), overall_rating: "2.00" },
  ]);
  assert.equal(matcher.meanRating, 2.5);
});
