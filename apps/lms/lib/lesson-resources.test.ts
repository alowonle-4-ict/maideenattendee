import assert from "node:assert/strict";
import { test } from "node:test";

import { MAX_RESOURCE_BYTES, checkResource, resourceFolder, resourceKind, roomFor } from "./lesson-resources.ts";

test("accepted resource types and sizes", () => {
  assert.equal(checkResource({ name: "Week 1 slides.pptx", size: 5_000_000 }), null);
  assert.equal(checkResource({ name: "handout.PDF", size: MAX_RESOURCE_BYTES }), null);
  assert.match(checkResource({ name: "big.pdf", size: MAX_RESOURCE_BYTES + 1 }) ?? "", /larger than 20 MB/);
  assert.match(checkResource({ name: "setup.exe", size: 10 }) ?? "", /isn't an accepted type/);
  assert.match(checkResource({ name: "empty.docx", size: 0 }) ?? "", /empty/);
});

test("a lesson holds at most 10 files", () => {
  assert.equal(roomFor(0, 10), null);
  assert.equal(roomFor(7, 3), null);
  assert.match(roomFor(8, 3) ?? "", /add 2 more/);
  assert.match(roomFor(10, 1) ?? "", /Remove one first/);
  assert.match(roomFor(0, 0) ?? "", /at least one/);
});

test("folder and kind labels", () => {
  assert.equal(resourceFolder({ institutionId: "i", courseId: "c", lessonId: "l" }), "i/c/l/");
  assert.equal(resourceKind("a.pptx"), "PowerPoint");
  assert.equal(resourceKind("a.csv"), "Spreadsheet");
  assert.equal(resourceKind("a.JPG"), "Image");
  assert.equal(resourceKind("notes.txt"), "Text");
});
