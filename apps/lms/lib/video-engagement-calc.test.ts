import assert from "node:assert/strict";
import { test } from "node:test";

import { percent, tenthRange, videoStats, watchTime, type WatchRow } from "./video-engagement-calc.ts";

const video = { id: "v", title: "Stacks", section: "Week 1", durationSeconds: 600 };
const row = (student: string, watched: number, position: number, done = false): WatchRow => ({
  student_id: student,
  lesson_id: "v",
  watched_seconds: watched,
  last_position_seconds: position,
  completed_at: done ? "2026-12-01T10:00:00Z" : null,
});

test("counts starters and finishers among enrolled students only", () => {
  const [s] = videoStats([video], [row("a", 600, 600, true), row("b", 150, 160), row("lecturer", 600, 600, true), row("c", 0, 0)], ["a", "b", "c", "d"]);
  assert.equal(s.enrolled, 4);
  assert.equal(s.started, 2, "c has a row but watched nothing; the lecturer isn't enrolled");
  assert.equal(s.finished, 1);
  assert.equal(s.watchSeconds, 750);
  assert.equal(Math.round(s.averageWatched! * 100), 63, "(100% + 25%) / 2, rounded");
});

test("where unfinished viewers stop", () => {
  const rows = [row("a", 100, 70), row("b", 120, 90), row("c", 300, 330), row("d", 600, 600, true)];
  const [s] = videoStats([video], rows, ["a", "b", "c", "d"]);
  assert.deepEqual(s.stops, [0, 2, 0, 0, 0, 1, 0, 0, 0, 0]);
  assert.equal(s.peakStop, 1);
  assert.equal(s.dropOff, true, "3 of 4 starters didn't finish");
  assert.equal(tenthRange(1, 600), "1:00–2:00");
});

test("no drop-off flag with few viewers or unknown length", () => {
  const [few] = videoStats([video], [row("a", 10, 10), row("b", 10, 10)], ["a", "b"]);
  assert.equal(few.dropOff, false);
  const [unknown] = videoStats([{ ...video, durationSeconds: null }], [row("a", 10, 10)], ["a"]);
  assert.equal(unknown.averageWatched, null);
  assert.deepEqual(unknown.stops, Array(10).fill(0));
  assert.equal(unknown.peakStop, null);
  const [none] = videoStats([video], [], ["a"]);
  assert.equal(none.started, 0);
  assert.equal(none.averageWatched, null);
});

test("formatting", () => {
  assert.equal(percent(1, 3), 33);
  assert.equal(percent(1, 0), 0);
  assert.equal(watchTime(30), "under a minute");
  assert.equal(watchTime(2700), "45m");
  assert.equal(watchTime(12000), "3h 20m");
});
