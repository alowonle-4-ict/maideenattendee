import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { lessonHtml, parseNote, textToLines } from "./note-outline.ts";
import { pdfToLines } from "./pdf-text.ts";

const SAMPLE_PDF = new URL("../public/samples/lecture-note-sample.pdf", import.meta.url);
const SAMPLE_TXT = new URL("../public/samples/lecture-note-template.txt", import.meta.url);

function checkSample(outline: ReturnType<typeof parseNote>) {
  assert.equal(outline.title, "CSC 101 Introduction to Computing");
  assert.deepEqual(outline.sections.map((s) => s.title), ["Introduction to Computers", "Number Systems"]);
  const [one, two] = outline.sections;
  assert.deepEqual(one.lessons.map((l) => l.title), ["Introduction", "What is a computer?", "Components of a computer system"]);
  assert.deepEqual(two.lessons.map((l) => l.title), ["Introduction", "The binary number system", "Converting decimal to binary"]);
  assert.equal(one.lessons[0].videoId, "jNQXAC9IVRw");
  assert.equal(one.lessons[2].videoId, null);
  const what = one.lessons[1];
  assert.equal(what.blocks[0].kind, "p");
  assert.ok((what.blocks[0] as { text: string }).text.endsWith("input-process-output cycle."));
  assert.deepEqual(what.blocks[1], { kind: "heading", text: "Characteristics of a computer" });
  assert.equal(what.blocks[2].kind, "list");
  assert.equal((what.blocks[2] as { items: string[] }).items.length, 4);
  const parts = one.lessons[2].blocks.find((b) => b.kind === "list") as { ordered: boolean; items: string[] };
  assert.equal(parts.ordered, true);
  assert.equal(parts.items.length, 4);
  // The instruction line before SECTION 1 is reported, not imported.
  assert.match(outline.warnings[0] ?? "", /before the first section/);
}

test("the sample PDF becomes 2 sections with 3 lessons each", async () => {
  checkSample(parseNote(await pdfToLines(new Uint8Array(readFileSync(SAMPLE_PDF)))));
});

test("the text template gives the same outline", () => {
  checkSample(parseNote(textToLines(readFileSync(SAMPLE_TXT, "utf8"))));
});

test("wrapped lines join into one paragraph; a blank line splits them", () => {
  const o = parseNote(["SECTION 1: A", "1.1 B", "First line of a para-", "graph continues here.", "", "Second paragraph."]);
  assert.deepEqual(o.sections[0].lessons[0].blocks, [
    { kind: "p", text: "First line of a paragraph continues here." },
    { kind: "p", text: "Second paragraph." },
  ]);
});

test("Module / Chapter / Markdown headings are understood", () => {
  const o = parseNote(textToLines("# Basics\n## Variables\nText.\nMODULE 2 - Loops\n2.1 For loops\nText."));
  assert.deepEqual(o.sections.map((s) => s.title), ["Basics", "Loops"]);
  assert.deepEqual(o.sections.map((s) => s.lessons[0].title), ["Variables", "For loops"]);
});

test("body text that starts with 'Week 3' is not a section", () => {
  const o = parseNote(["SECTION 1: Plan", "1.1 Timetable", "Week 3 covers sorting algorithms."]);
  assert.equal(o.sections.length, 1);
  assert.equal(o.sections[0].lessons[0].blocks.length, 1);
});

test("without SECTION words, '1 Title' is a section only when 1.1 follows", () => {
  const o = parseNote(textToLines("1 Introduction\n1.1 Scope\nSome text.\n1. a list item\n2 Data\n2.1 Types\nMore text."));
  assert.deepEqual(o.sections.map((s) => s.title), ["Introduction", "Data"]);
  assert.equal(o.sections[0].lessons[0].blocks.at(-1)?.kind, "list");
});

test("bad or extra video links are reported", () => {
  const o = parseNote(["SECTION 1: A", "1.1 B", "VIDEO: https://example.com/x", "Text.", "1.2 C", "Video: https://youtu.be/jNQXAC9IVRw", "https://youtu.be/aaaaaaaaaaa", "Text."]);
  assert.equal(o.sections[0].lessons[0].videoId, null);
  assert.equal(o.sections[0].lessons[1].videoId, "jNQXAC9IVRw");
  assert.equal(o.warnings.length, 2);
});

test("empty lessons and sections are left out with a warning", () => {
  const o = parseNote(["SECTION 1: A", "1.1 Empty", "1.2 Full", "Text.", "SECTION 2: Nothing"]);
  assert.deepEqual(o.sections[0].lessons.map((l) => l.title), ["Full"]);
  assert.equal(o.sections.length, 1);
  assert.equal(o.warnings.length, 2);
});

test("lesson HTML escapes the note's text", () => {
  assert.equal(
    lessonHtml([{ kind: "p", text: "a < b & <script>" }, { kind: "list", ordered: false, items: ["x"] }]),
    "<p>a &lt; b &amp; &lt;script&gt;</p>\n<ul><li>x</li></ul>"
  );
});
