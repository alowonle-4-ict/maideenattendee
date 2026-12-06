import assert from "node:assert/strict";
import { test } from "node:test";

import { hasContent, isHtml, sanitizeLessonHtml } from "./rich-text.ts";

test("keeps formatting, tables and https images", () => {
  const html =
    '<h2>Stacks</h2><p style="text-align: center">A <strong>stack</strong> is <em>LIFO</em>.</p>' +
    '<table style="border-collapse: collapse; width: 100%"><tbody><tr><th>Op</th><td colspan="2">push</td></tr></tbody></table>' +
    '<img src="https://abc.supabase.co/storage/v1/object/public/lms-lesson-media/x.png" alt="diagram" width="400">';
  const clean = sanitizeLessonHtml(html);
  assert.match(clean, /<h2>Stacks<\/h2>/);
  assert.match(clean, /style="text-align:center"/);
  assert.match(clean, /<td colspan="2">push<\/td>/);
  assert.match(clean, /<img src="https:\/\/abc\.supabase\.co\/[^"]+" alt="diagram" width="400" \/>/);
});

test("removes scripts, event handlers, iframes and javascript links", () => {
  const clean = sanitizeLessonHtml(
    '<p onclick="steal()">Hi</p><script>alert(1)</script><iframe src="https://evil.example"></iframe>' +
      '<a href="javascript:alert(1)">click</a><img src="x" onerror="alert(1)"><img src="http://plain.example/a.png">'
  );
  assert.doesNotMatch(clean, /onclick|onerror|<script|alert|<iframe/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.doesNotMatch(clean, /<img/i, "non-https or broken images are dropped");
  assert.match(clean, /<p>Hi<\/p>/);
});

test("keeps the column widths TinyMCE writes for tables", () => {
  const clean = sanitizeLessonHtml(
    '<table style="border-collapse: collapse; width: 100%;" border="1"><colgroup><col style="width: 49.8311%;"></colgroup><tbody><tr><td style="height: 22.5px;">a</td></tr></tbody></table>'
  );
  assert.ok(clean.includes('<col style="width:49.8311%" />'), clean);
  assert.ok(clean.includes('<td style="height:22.5px">a</td>'), clean);
});

test("links open safely in a new tab", () => {
  const clean = sanitizeLessonHtml('<a href="https://example.com">site</a>');
  assert.match(clean, /target="_blank"/);
  assert.match(clean, /rel="noopener noreferrer nofollow"/);
});

test("drops styles outside the allowed set", () => {
  const clean = sanitizeLessonHtml('<p style="position: fixed; color: #ff0000; background-image: url(x)">x</p>');
  assert.equal(clean, '<p style="color:#ff0000">x</p>');
});

test("tells editor HTML from older plain-text lessons, and empty from real content", () => {
  assert.equal(isHtml("<p>Hello</p>"), true);
  assert.equal(isHtml("Line one\nLine two"), false);
  assert.equal(hasContent("<p>&nbsp;</p><p> </p>"), false);
  assert.equal(hasContent("<p>Text</p>"), true);
  assert.equal(hasContent('<p><img src="https://x/y.png"></p>'), true);
});
