import assert from "node:assert/strict";
import { test } from "node:test";

import { answerText, quizCsv, quizFileName, type ExportQuestion } from "./quiz-export.ts";

const mcq: ExportQuestion = {
  type: "single_choice",
  prompt: "What is 2 + 2?",
  points: 1,
  options: [{ id: "a", text: "3" }, { id: "b", text: "4" }, { id: "c", text: "5" }, { id: "d", text: "=1+1" }],
  key: { correct: "b" },
};
const essay: ExportQuestion = { type: "essay", prompt: "Explain binary.", points: 10, options: [], key: { guide: "Base 2 (5)\nBits (5)" } };

test("answers are written as option letters or words", () => {
  assert.equal(answerText(mcq), "B");
  assert.equal(answerText({ ...mcq, type: "multiple_choice", key: { correct: ["a", "c"] } }), "A, C");
  assert.equal(answerText({ ...mcq, type: "true_false", options: [], key: { correct: false } }), "False");
  assert.equal(answerText(essay), "");
});

test("CSV has one row per question with options, answer, marks and guide", () => {
  const [header, row1, row2] = quizCsv([mcq, essay]).replace("﻿", "").split("\r\n");
  assert.equal(header, '"No","Type","Question","Option A","Option B","Option C","Option D","Option E","Option F","Correct answer","Marks","Marking guide"');
  assert.equal(row1, `"1","Multiple choice (one answer)","What is 2 + 2?","3","4","5","'=1+1","","","B","1",""`);
  assert.equal(row2, `"2","Essay","Explain binary.","","","","","","","","10","Base 2 (5)\nBits (5)"`);
});

test("file names are safe", () => {
  assert.equal(quizFileName("CSC 301", "Test #1: Stacks/Queues", "csv"), "CSC-301-Test-1-Stacks-Queues.csv");
});
