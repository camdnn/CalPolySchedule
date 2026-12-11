// A section is one class number. Some sections meet more than once a week at
// different times (e.g. MWF lecture plus an R hour), which the database stores
// as several rows; every check here looks at all of a section's meetings.

// Groups rows by class_nbr, keeping row order. Each section keeps its first
// row's fields (days/start_time/end_time included, for older clients) and adds
// `meetings`: every { days, start_time, end_time } it has.
function groupMeetings(rows) {
  const byNbr = new Map();
  for (const row of rows) {
    const meeting = { days: row.days, start_time: row.start_time, end_time: row.end_time };
    const existing = byNbr.get(row.class_nbr);
    if (existing) existing.meetings.push(meeting);
    else byNbr.set(row.class_nbr, { ...row, meetings: [meeting] });
  }
  return [...byNbr.values()];
}

// "HH:MM:SS" -> minutes from midnight.
function timeToMin(t) {
  if (!t) return 0;
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

// Meetings with no days or times (TBA, online) never conflict with anything.
function isTimed(m) {
  return Boolean(m.days && m.start_time && m.end_time);
}

function meetingsOverlap(a, b) {
  if (!isTimed(a) || !isTimed(b)) return false;
  if (![...b.days].some((d) => a.days.includes(d))) return false;
  // "HH:MM:SS" strings compare correctly as text.
  return a.start_time < b.end_time && b.start_time < a.end_time;
}

// Two sections conflict when any meeting of one overlaps any meeting of the other.
function sectionsConflict(a, b) {
  return a.meetings.some((ma) => b.meetings.some((mb) => meetingsOverlap(ma, mb)));
}

// Days on campus, and total minutes between classes summed over each day.
function calcMeta(sections) {
  const byDay = new Map();
  for (const s of sections) {
    for (const m of s.meetings) {
      if (!isTimed(m)) continue;
      const span = { start: timeToMin(m.start_time), end: timeToMin(m.end_time) };
      for (const day of m.days) {
        if (!byDay.has(day)) byDay.set(day, []);
        byDay.get(day).push(span);
      }
    }
  }
  let totalGap = 0;
  for (const spans of byDay.values()) {
    spans.sort((a, b) => a.start - b.start);
    let busyUntil = spans[0].end;
    for (const { start, end } of spans.slice(1)) {
      if (start > busyUntil) totalGap += start - busyUntil;
      busyUntil = Math.max(busyUntil, end);
    }
  }
  return { daysOnCampus: byDay.size, totalGap };
}

// User filters, all optional:
//   startTime / endTime  "HH:MM": every meeting must sit inside the window
//   days                 "M,W,F": every meeting day must be one of these
//   blocked              [{ day, startMin, endMin }]: no meeting may overlap one
// Meetings without times fail the window and day filters (as the old SQL
// comparisons against NULL did) but are never blocked.
function sectionPassesFilters(section, { startTime, endTime, days, blocked = [] }) {
  const allowedDays = days ? new Set(days.split(",")) : null;
  return section.meetings.every((m) => {
    if (startTime && !(m.start_time && timeToMin(m.start_time) >= timeToMin(startTime))) return false;
    if (endTime && !(m.end_time && timeToMin(m.end_time) <= timeToMin(endTime))) return false;
    if (allowedDays && !(m.days && [...m.days].every((d) => allowedDays.has(d)))) return false;
    if (!isTimed(m)) return true;
    const start = timeToMin(m.start_time);
    const end = timeToMin(m.end_time);
    return !blocked.some(
      (slot) => m.days.includes(slot.day) && start < slot.endMin && slot.startMin < end
    );
  });
}

module.exports = { groupMeetings, sectionsConflict, calcMeta, sectionPassesFilters, isTimed };
