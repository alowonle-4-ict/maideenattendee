import assert from "node:assert/strict";
import { test } from "node:test";

import { docxHtmlToLines } from "./docx-lines.ts";
import { parseNote } from "./note-outline.ts";

test("Word heading styles become sections, lessons and headings", () => {
  const lines = docxHtmlToLines("<h1>Introduction to Computing</h1><h2>What is a computer?</h2><h3>Hardware</h3><p>The parts you can touch.</p>");
  assert.deepEqual(lines, ["# Introduction to Computing", "", "## What is a computer?", "", "### Hardware", "", "The parts you can touch.", ""]);
});

test("headings already written as SECTION / 1.1 pass through as typed", () => {
  const lines = docxHtmlToLines("<h1>SECTION 1: Basics</h1><h2>1.1 Bits</h2><h3>1.1.1 Bytes</h3>");
  assert.deepEqual(lines.filter(Boolean), ["SECTION 1: Basics", "1.1 Bits", "1.1.1 Bytes"]);
});

test("lists, line breaks, tables and entities", () => {
  const lines = docxHtmlToLines(
    "<p>One<br />Two &amp; three</p><ul><li>Apple</li><li>Pear<ul><li>Small</li></ul></li></ul><ol><li>First</li></ol>" +
      "<table><tr><th><p>Term</p></th><th><p>Meaning</p></th></tr><tr><td><p>CPU</p></td><td><p>Processor</p></td></tr></table>",
  );
  assert.deepEqual(lines, ["One", "Two & three", "", "• Apple", "• Pear", "• Small", "", "1) First", "", "Term | Meaning", "", "CPU | Processor", ""]);
});

test("a linked YouTube video keeps its address", () => {
  const lines = docxHtmlToLines('<p>Video: <a href="https://youtu.be/dQw4w9WgXcQ">Watch here</a></p><p><a href="https://example.com">Other site</a></p>');
  assert.equal(lines[0], "Video: https://youtu.be/dQw4w9WgXcQ");
  assert.equal(lines[2], "Other site");
});

test("footnote markers are dropped", () => {
  const lines = docxHtmlToLines('<p>Claim<sup><a href="#footnote-1" id="footnote-ref-1">[1]</a></sup> here.</p>');
  assert.equal(lines[0], "Claim here.");
});

test("end to end: a Word note becomes an outline", () => {
  const html =
    "<p>Course note: CSC101</p>" +
    "<h1>Getting started</h1><p>Welcome text.</p>" +
    '<h2>Variables</h2><p>Video: <a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">clip</a></p><p>A variable holds a value.</p><ul><li>int</li><li>str</li></ul>' +
    "<h2>Loops</h2><h3>For loops</h3><p>Repeat things.</p>" +
    "<h1>SECTION 2: Functions</h1><h2>2.1 Defining</h2><p>Use def.</p>";
  const outline = parseNote(docxHtmlToLines(html));
  assert.deepEqual(
    outline.sections.map((s) => [s.title, s.lessons.map((l) => l.title)]),
    [
      ["Getting started", ["Introduction", "Variables", "Loops"]],
      ["Functions", ["Defining"]],
    ],
  );
  const variables = outline.sections[0].lessons[1];
  assert.equal(variables.videoId, "dQw4w9WgXcQ");
  assert.deepEqual(variables.blocks.at(-1), { kind: "list", ordered: false, items: ["int", "str"] });
  assert.deepEqual(outline.sections[0].lessons[2].blocks[0], { kind: "heading", text: "For loops" });
});
