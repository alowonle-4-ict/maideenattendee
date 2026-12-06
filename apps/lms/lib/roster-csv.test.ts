import assert from "node:assert/strict";
import { test } from "node:test";

import { rosterCsv, type RosterRow } from "./roster-csv.ts";

const row: RosterRow = {
  studentId: "s1",
  name: 'Ada "The Coder" Obi',
  matric: "CSC/21/001",
  email: "ada@example.com",
  enrolledAt: "2026-12-01T10:00:00Z",
  lessonsCompleted: 3,
  lessonCount: 4,
  progressPercent: 75,
  quizzesTaken: 1,
  quizCount: 2,
  quizAveragePercent: 80,
  lastActivity: "2026-12-05T14:30:00Z",
  certificateIssued: false,
};

test("CSV has a BOM, a header and quoted, escaped fields", () => {
  const csv = rosterCsv([row]);
  assert.ok(csv.startsWith("﻿\"Name\","));
  const line = csv.split("\r\n")[1];
  assert.match(line, /^"Ada ""The Coder"" Obi","CSC\/21\/001","ada@example.com","2026-12-01","3","4","75","1","2","80","2026-12-05 14:30",""$/);
});

test("formula-looking values can't run in a spreadsheet", () => {
  const csv = rosterCsv([{ ...row, name: "=HYPERLINK(\"http://x\")", matric: "+123" }]);
  const line = csv.split("\r\n")[1];
  assert.ok(line.startsWith(`"'=HYPERLINK(""http://x"")","'+123"`), line);
});

test("missing values are empty, certificate shows Issued", () => {
  const line = rosterCsv([{ ...row, matric: null, quizAveragePercent: null, lastActivity: null, certificateIssued: true }]).split("\r\n")[1];
  assert.match(line, /^"[^"]+(?:""[^"]+)*","",/);
  assert.ok(line.endsWith(`"","","Issued"`), line);
});
