import assert from "node:assert/strict";
import { test } from "node:test";

import { MAX_NOTE_CHARS, buildGenerationRequest, normaliseGenerated } from "./question-gen-utils.ts";
import { htmlToPlainText } from "./rich-text.ts";

const limits = { mcqCount: 2, essayCount: 1, essayMarks: 10 };
const good = {
  type: "single_choice", prompt: "Which base does binary use?", options: ["2", "8", "10", "16"], correct_index: 0,
  explanation: "Binary is base 2.", marking_guide: "", source_lesson: "Binary",
};

test("valid questions are kept, bad ones dropped, counts capped", () => {
  const out = normaliseGenerated(
    {
      questions: [
        good,
        { ...good, options: ["2", "2", "3", "4"] }, // duplicate options
        { ...good, correct_index: 7 }, // out of range
        { ...good, prompt: "  " }, // empty
        { ...good, prompt: "Second question here?" },
        { ...good, prompt: "Third, over the limit?" },
        { type: "essay", prompt: "Explain how binary works.", options: [], correct_index: 0, explanation: "", marking_guide: "Base 2 (5)\nBits (5)", source_lesson: "Binary" },
        { type: "essay", prompt: "Second essay over the limit.", options: [], correct_index: 0, explanation: "", marking_guide: "", source_lesson: "" },
      ],
    },
    limits
  );
  assert.deepEqual(out.map((q) => q.type), ["single_choice", "single_choice", "essay"]);
  assert.equal(out[2].points, 10);
  assert.equal(out[2].type === "essay" && out[2].guide, "Base 2 (5)\nBits (5)");
});

test("garbage output gives no questions", () => {
  assert.deepEqual(normaliseGenerated("nope", limits), []);
  assert.deepEqual(normaliseGenerated({ questions: "x" }, limits), []);
});

test("notes are wrapped in tags and cut off when too long", () => {
  const short = buildGenerationRequest({ courseTitle: "CSC 101", notes: [{ lesson: 'A "quoted" title', text: "Body" }], mcqCount: 5, essayCount: 0, essayMarks: 10, difficulty: "easy" });
  assert.match(short.text, /<lecture_note lesson="A 'quoted' title">\nBody\n<\/lecture_note>/);
  assert.doesNotMatch(short.text, /essay question is worth/);
  assert.equal(short.truncated, false);
  const long = buildGenerationRequest({ courseTitle: "X", notes: [{ lesson: "L", text: "a".repeat(MAX_NOTE_CHARS + 10) }, { lesson: "M", text: "b" }], mcqCount: 1, essayCount: 1, essayMarks: 5, difficulty: "hard" });
  assert.equal(long.truncated, true);
  assert.doesNotMatch(long.text, /lesson="M"/);
});

test("lesson HTML becomes readable plain text", () => {
  assert.equal(
    htmlToPlainText("<h3>Title</h3><p>One &amp; two</p><ul><li>x</li><li>y</li></ul><p>a<br>b</p>"),
    "Title\nOne & two\n• x\n• y\na\nb"
  );
});
