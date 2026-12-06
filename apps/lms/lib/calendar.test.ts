import assert from "node:assert/strict";
import { test } from "node:test";

import { buildIcs, eventPath, groupByDay, lagosDay, lagosTime, monthGrid, monthRange, parseMonth, shiftMonth, type CalendarEvent } from "./calendar.ts";

const due: CalendarEvent = {
  kind: "assignment_due",
  item_id: "a1",
  course_id: "c1",
  course_code: "CSC301",
  title: "Linked lists, part 2",
  starts_at: "2026-12-05T22:30:00.000Z",
  ends_at: "2026-12-05T22:30:00.000Z",
};

test("times are shown in West Africa Time", () => {
  assert.equal(lagosDay(due.starts_at), "2026-12-05");
  assert.equal(lagosDay("2026-12-05T23:30:00Z"), "2026-12-06", "11:30pm UTC is past midnight in Lagos");
  assert.equal(lagosTime(due.starts_at), "23:30");
});

test("months from ?m=", () => {
  const now = Date.parse("2026-12-31T23:30:00Z"); // already 1 January in Lagos
  assert.deepEqual(parseMonth(undefined, now), { year: 2027, month: 1 });
  assert.deepEqual(parseMonth("2027-03", now), { year: 2027, month: 3 });
  assert.deepEqual(parseMonth("2027-13", now), { year: 2027, month: 1 });
  assert.deepEqual(parseMonth("junk", now), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
  assert.deepEqual(monthRange(2026, 12), { from: "2026-11-30T23:00:00.000Z", to: "2026-12-31T23:00:00.000Z" });
});

test("month grid starts on Monday and covers the month", () => {
  const weeks = monthGrid(2026, 12); // 1 December 2026 is a Tuesday
  assert.equal(weeks[0][0], "2026-11-30");
  assert.equal(weeks[0][1], "2026-12-01");
  assert.ok(weeks.every((w) => w.length === 7));
  assert.equal(weeks.at(-1)!.includes("2026-12-31"), true);
  assert.equal(weeks.length, 5);
});

test("links and day groups", () => {
  assert.equal(eventPath(due), "/learn/c1/assignments/a1");
  assert.equal(eventPath({ ...due, kind: "quiz_closes" }), "/learn/c1/assessments/a1");
  assert.equal(eventPath({ ...due, kind: "live_class" }), "/learn/c1/live");
  const later = { ...due, item_id: "a2", starts_at: "2026-12-05T08:00:00Z", ends_at: "2026-12-05T09:00:00Z" };
  const days = groupByDay([due, later]);
  assert.deepEqual([...days.keys()], ["2026-12-05"]);
  assert.deepEqual(days.get("2026-12-05")!.map((e) => e.item_id), ["a2", "a1"]);
});

test("the .ics file follows RFC 5545", () => {
  const ics = buildIcs([due], "https://lms.example", Date.parse("2026-12-01T00:00:00Z"));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(ics), "every line ends in CRLF");
  assert.ok(ics.includes("UID:assignment_due-a1@maideen-lms"));
  assert.ok(ics.includes("DTSTART:20261205T223000Z"));
  assert.ok(ics.includes("DTSTAMP:20261201T000000Z"));
  assert.ok(ics.includes("SUMMARY:Due: Linked lists\\, part 2 (CSC301)"), "commas are escaped");
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, `too long: ${line}`);
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes("DESCRIPTION:CSC301 on Maideen LMS\\nhttps://lms.example/learn/c1/assignments/a1"));
});
