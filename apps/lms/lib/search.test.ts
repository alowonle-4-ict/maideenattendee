import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanQuery, highlight, ilikePattern, orFilter, plainText, snippet, textMatches } from "./search.ts";

test("queries are trimmed and need two characters", () => {
  assert.equal(cleanQuery("  linked   lists "), "linked lists");
  assert.equal(cleanQuery("a"), null);
  assert.equal(cleanQuery(undefined), null);
  assert.equal(cleanQuery("x".repeat(300))?.length, 100);
});

test("filters can't be broken by what the user types", () => {
  assert.equal(ilikePattern("50%_off"), "%50\\%\\_off%");
  assert.equal(ilikePattern("a,b(c)"), "%a_b_c_%");
  assert.equal(orFilter(["title", "body"], "stack"), "title.ilike.%stack%,body.ilike.%stack%");
});

test("HTML becomes readable text", () => {
  assert.equal(plainText("<p>Big&nbsp;O &amp; <strong>arrays</strong></p><script>x()</script>"), "Big O & arrays");
  assert.equal(textMatches("strong", "<p><strong>Arrays</strong></p>"), false, "tag names don't match");
  assert.equal(textMatches("arrays", "<p><strong>Arrays</strong></p>"), true);
});

test("highlighting is case-insensitive", () => {
  assert.deepEqual(highlight("Stacks and stack frames", "stack"), [
    { text: "Stack", match: true },
    { text: "s and ", match: false },
    { text: "stack", match: true },
    { text: " frames", match: false },
  ]);
  assert.deepEqual(highlight("nothing", "zzz"), [{ text: "nothing", match: false }]);
});

test("snippets centre on the match", () => {
  const text = `${"intro ".repeat(40)}the queue is FIFO ${"outro ".repeat(40)}`;
  const s = snippet(text, "queue", 60);
  assert.ok(s.includes("queue"));
  assert.ok(s.startsWith("…") && s.endsWith("…"));
  assert.ok(s.length <= 64);
  assert.equal(snippet("short text", "zzz"), "short text");
});
