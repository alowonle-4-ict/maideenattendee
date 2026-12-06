import assert from "node:assert/strict";
import { test } from "node:test";

import { MAX_FILE_BYTES, checkFile, formatBytes, safeFileName, submissionFolder } from "./assignment-files.ts";

test("accepted types and sizes", () => {
  assert.equal(checkFile({ name: "Essay.DOCX", size: 1000 }), null);
  assert.equal(checkFile({ name: "scan.jpeg", size: MAX_FILE_BYTES }), null);
  assert.match(checkFile({ name: "virus.exe", size: 10 }) ?? "", /isn't an accepted type/);
  assert.match(checkFile({ name: "noext", size: 10 }) ?? "", /isn't an accepted type/);
  assert.match(checkFile({ name: "big.pdf", size: MAX_FILE_BYTES + 1 }) ?? "", /larger than 10 MB/);
  assert.match(checkFile({ name: "empty.pdf", size: 0 }) ?? "", /empty/);
});

test("file names are made safe for storage", () => {
  assert.equal(safeFileName("My Essay (final) v2.docx"), "My-Essay-final-v2.docx");
  assert.equal(safeFileName("../../etc/passwd.pdf"), "etcpasswd.pdf");
  assert.equal(safeFileName("Àdébáyọ̀ report.PDF"), "Adebayo-report.pdf");
  assert.equal(safeFileName("???.pdf"), "file.pdf");
});

test("storage folder and sizes", () => {
  assert.equal(submissionFolder({ institutionId: "i", courseId: "c", assignmentId: "a", studentId: "s" }), "i/c/a/s/");
  assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(3.5 * 1024 * 1024), "3.5 MB");
});
