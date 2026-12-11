const test = require("node:test");
const assert = require("node:assert/strict");
const { groupMeetings, sectionsConflict, calcMeta } = require("./sections");

const row = (class_nbr, days, start_time, end_time, extra = {}) =>
  ({ class_nbr, subject: "CSC", catalog_nbr: "1001", component: "LEC", days, start_time, end_time, ...extra });

test("rows sharing a class number become one section with every meeting", () => {
  const sections = groupMeetings([
    row(100, "MWF", "09:10:00", "10:00:00"),
    row(100, "R", "14:10:00", "15:00:00"),
    row(200, "TR", "08:10:00", "09:30:00"),
  ]);
  assert.equal(sections.length, 2);
  assert.deepEqual(sections[0].meetings, [
    { days: "MWF", start_time: "09:10:00", end_time: "10:00:00" },
    { days: "R", start_time: "14:10:00", end_time: "15:00:00" },
  ]);
  // The first meeting stays on the section for older clients.
  assert.equal(sections[0].days, "MWF");
});

test("sections conflict when any of their meetings overlap", () => {
  const [lecture, lab, other] = groupMeetings([
    row(100, "MWF", "09:10:00", "10:00:00"),
    row(100, "R", "14:10:00", "15:00:00"),
    row(200, "TR", "14:40:00", "16:00:00"),
    row(300, "TR", "08:10:00", "09:30:00"),
  ]);
  assert.equal(sectionsConflict(lecture, lab), true);
  assert.equal(sectionsConflict(lab, lecture), true);
  assert.equal(sectionsConflict(lecture, other), false);
});

test("back-to-back and TBA sections do not conflict", () => {
  const [a, b, tba] = groupMeetings([
    row(1, "MW", "09:10:00", "10:00:00"),
    row(2, "MW", "10:00:00", "11:00:00"),
    row(3, null, null, null),
  ]);
  assert.equal(sectionsConflict(a, b), false);
  assert.equal(sectionsConflict(a, tba), false);
});

test("calcMeta counts campus days and minutes of gap within each day", () => {
  const sections = groupMeetings([
    row(1, "MW", "08:10:00", "09:00:00"),
    row(2, "MW", "10:10:00", "11:00:00"), // 70 min gap after 1 on M and W
    row(2, "F", "13:10:00", "14:00:00"),  // alone on F: no gap
    row(3, null, null, null),
  ]);
  assert.deepEqual(calcMeta(sections), { daysOnCampus: 3, totalGap: 140 });
});

test("calcMeta ignores overlap rather than counting negative gaps", () => {
  const sections = groupMeetings([
    row(1, "T", "08:00:00", "10:00:00"),
    row(2, "T", "09:00:00", "09:30:00"),
    row(3, "T", "10:30:00", "11:00:00"),
  ]);
  // Busy 8:00–10:00, then free until 10:30.
  assert.deepEqual(calcMeta(sections), { daysOnCampus: 1, totalGap: 30 });
});

test("a section passes the time window, day and blocked filters only if every meeting does", () => {
  const { sectionPassesFilters } = require("./sections");
  const [split] = groupMeetings([
    row(1, "MW", "09:10:00", "10:00:00"),
    row(1, "F", "17:10:00", "18:00:00"),
  ]);
  assert.equal(sectionPassesFilters(split, {}), true);
  assert.equal(sectionPassesFilters(split, { startTime: "08:00", endTime: "17:00" }), false);
  assert.equal(sectionPassesFilters(split, { startTime: "08:00", endTime: "18:00" }), true);
  assert.equal(sectionPassesFilters(split, { days: "M,W" }), false);
  assert.equal(sectionPassesFilters(split, { days: "M,W,F" }), true);
  const friEvening = { day: "F", startMin: 17 * 60, endMin: 19 * 60 };
  assert.equal(sectionPassesFilters(split, { blocked: [friEvening] }), false);
});

test("TBA sections fail time and day filters, as the old SQL filter did, but are never blocked", () => {
  const { sectionPassesFilters } = require("./sections");
  const [tba] = groupMeetings([row(1, null, null, null)]);
  assert.equal(sectionPassesFilters(tba, { startTime: "08:00" }), false);
  assert.equal(sectionPassesFilters(tba, { days: "M" }), false);
  assert.equal(sectionPassesFilters(tba, { blocked: [{ day: "M", startMin: 0, endMin: 1440 }] }), true);
});
