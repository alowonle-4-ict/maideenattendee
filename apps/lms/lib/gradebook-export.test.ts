import assert from "node:assert/strict";
import { test } from "node:test";

import { gradeStudent, type GradeItem } from "./gradebook-calc.ts";
import { gradebookCsv } from "./gradebook-export.ts";

test("gradebook CSV has one column per item plus averages, total and grade", () => {
  const items: GradeItem[] = [
    { id: "q", kind: "quiz", title: "Week 1", deadline: "2026-01-01T00:00:00Z" },
    { id: "a", kind: "assignment", title: "Essay", deadline: null },
  ];
  const grade = gradeStudent(items, { a: { state: "pending" } }, { quiz: 40, assignment: 60 }, Date.parse("2026-12-01"));
  const [header, row] = gradebookCsv(items, { quiz: 40, assignment: 60 }, [{ name: "Ada", matric: "A1", grade }])
    .replace("﻿", "")
    .split("\r\n");
  assert.equal(header, '"Name","Matric number","Quiz: Week 1 (%)","Assignment: Essay (%)","Quizzes (%) [40%]","Assignments (%) [60%]","Total (%)","Grade"');
  assert.equal(row, '"Ada","A1","0 (missing)","To mark","0","","0","F"');
});
