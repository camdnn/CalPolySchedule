// Matches class-offering instructor names ("First Middle Last") to
// PolyRatings professors ("Last, First").
//
// A professor is a candidate when their surname equals a run of whole name
// tokens after the instructor's first token (so "Colleen Marlow Buchanan" can
// match "Marlow, Colleen" but never "Lee" or "Ma"), and their first name fits
// a given-name token before that surname. Candidates are ranked, best first:
//   1. surname at the end of the name, over one in the middle
//   2. exact first given name > exact middle name > prefix ("Chris" ~
//      "Christian") or nickname ("Bob" ~ "Robert") > initial, but only when
//      the instructor's first given name is itself an initial ("Bruellman, R")
// The single best candidate wins; a tie or no candidate -> null.

const { meanRating } = require("./scoring");
const { isNicknameOf } = require("./nicknames");

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv"]);

// "José Navarro-Ruiz Jr." -> ["jose", "navarro", "ruiz"]
function tokenize(name) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/[^a-z\s]/g, "")
    .split(/\s+/)
    .filter((t) => t && !SUFFIXES.has(t));
}

function createProfessorMatcher(professors) {
  // surname (space-joined tokens) -> [{ first, professor }]
  const bySurname = new Map();
  for (const p of professors) {
    const [last, first = ""] = p.professor_name.split(",");
    const key = tokenize(last).join(" ");
    if (!key) continue;
    if (!bySurname.has(key)) bySurname.set(key, []);
    bySurname.get(key).push({ first: tokenize(first)[0] || "", professor: p });
  }

  // How well a professor's first name fits the instructor's given names.
  // Lower is better; null when it fits none of them.
  function firstNameRank(profFirst, given) {
    if (given[0] === profFirst) return 0;
    if (given.includes(profFirst)) return 1;
    const shortFormOf = (g) => g.length > 1 && (g.startsWith(profFirst) || isNicknameOf(profFirst, g));
    if (shortFormOf(given[0])) return 2;
    if (given.some(shortFormOf)) return 3;
    if (given[0].length === 1 && profFirst.startsWith(given[0])) return 4;
    return null;
  }

  // Surname position dominates first-name fit.
  const SURNAME_IN_MIDDLE_PENALTY = 10;

  function match(instructorName) {
    if (!instructorName) return null;
    // A few instructors are listed "Last, First": put them in name order.
    const [before, after] = instructorName.split(",");
    const tokens = tokenize(after === undefined ? before : `${after} ${before}`);

    const ranks = new Map(); // professor -> best rank (lower is better)
    for (let i = 1; i < tokens.length; i++) {
      for (let j = i + 1; j <= tokens.length; j++) {
        const candidates = bySurname.get(tokens.slice(i, j).join(" "));
        if (!candidates) continue;
        // Given names come before the surname; later tokens are more surname.
        const given = tokens.slice(0, i);
        const surnamePenalty = j === tokens.length ? 0 : SURNAME_IN_MIDDLE_PENALTY;
        for (const c of candidates) {
          if (!c.first) continue;
          const nameRank = firstNameRank(c.first, given);
          if (nameRank === null) continue;
          const rank = surnamePenalty + nameRank;
          if (!ranks.has(c.professor) || rank < ranks.get(c.professor)) ranks.set(c.professor, rank);
        }
      }
    }
    if (ranks.size === 0) return null;
    const best = Math.min(...ranks.values());
    const winners = [...ranks].filter(([, r]) => r === best);
    return winners.length === 1 ? winners[0][0] : null;
  }

  // The prior for schedule scoring (see scoring.js).
  return { match, meanRating: meanRating(professors) };
}

module.exports = { createProfessorMatcher };
