import assert from "node:assert/strict";
import { test } from "node:test";

import { absolute, announcementEmail, chunk, escapeHtml, isEmail, messageEmail, unsubscribeUrl } from "./email-templates.ts";

const course = { code: "CSC301", title: "Data <Structures>" };

test("HTML is escaped", () => {
  assert.equal(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`), "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;");
});

test("lists are split into batches of 100", () => {
  const parts = chunk(Array.from({ length: 250 }, (_, i) => i));
  assert.deepEqual(parts.map((p) => p.length), [100, 100, 50]);
  assert.deepEqual(chunk([]), []);
});

test("only plausible addresses are emailed", () => {
  assert.ok(isEmail("tunde@uni.edu.ng"));
  assert.ok(!isEmail(""));
  assert.ok(!isEmail("no-at-sign"));
  assert.ok(!isEmail("a@b"));
  assert.ok(!isEmail("Evil <x@y.com>"));
  assert.ok(!isEmail(null));
});

test("links are absolute and unsubscribe links carry the kind", () => {
  assert.equal(absolute("https://lms.app/", "/learn"), "https://lms.app/learn");
  assert.equal(absolute("https://lms.app", "learn"), "https://lms.app/learn");
  assert.equal(unsubscribeUrl("https://lms.app", "abc", "messages"), "https://lms.app/unsubscribe/abc?kind=messages");
});

test("announcement emails link to the course and escape the course name", () => {
  const e = announcementEmail({
    to: "s@uni.edu",
    base: "https://lms.app",
    token: "tok",
    course,
    courseId: "c1",
    title: "Test 1 <moved>",
    bodyHtml: "<p>Now on <strong>Friday</strong></p>",
    authorName: "",
  });
  assert.equal(e.subject, "[CSC301] Test 1 <moved>");
  assert.ok(e.html.includes("https://lms.app/learn/c1/announcements"));
  assert.ok(e.html.includes("<strong>Friday</strong>"), "sanitized body is kept as HTML");
  assert.ok(e.html.includes("Test 1 &lt;moved&gt;"));
  assert.ok(e.html.includes("Data &lt;Structures&gt;"));
  assert.ok(e.html.includes("Course staff posted"));
  assert.equal(e.unsubscribeUrl, "https://lms.app/unsubscribe/tok?kind=announcements");
  assert.ok(e.text.includes("Now on Friday"));
  assert.ok(e.text.includes(e.unsubscribeUrl));
});

test("message emails escape the body and link to the inbox", () => {
  const e = messageEmail({
    to: "s@uni.edu",
    base: "https://lms.app",
    token: "tok",
    course,
    messageId: "m1",
    subject: "Catching up",
    body: "Hi <b>Tunde</b>,\nsee me.\n\nThanks",
    senderName: "Dr. Bello",
  });
  assert.equal(e.subject, "[CSC301] Catching up");
  assert.ok(e.html.includes("Hi &lt;b&gt;Tunde&lt;/b&gt;,<br>see me.</p><p"));
  assert.ok(e.html.includes("https://lms.app/learn/inbox/m1"));
  assert.ok(e.html.includes("From Dr. Bello"));
  assert.ok(e.text.includes("Hi <b>Tunde</b>"), "plain text keeps the words as typed");
  assert.ok(e.text.includes("unsubscribe/tok?kind=messages"));
});

test("very long subjects are cut", () => {
  const e = messageEmail({ to: "a@b.co", base: "https://x.y", token: "t", course, messageId: "m", subject: "x".repeat(400), body: "b", senderName: "S" });
  assert.equal(e.subject.length, 250);
});

test("reminder digests list the soonest item first and link to each", async () => {
  const { reminderEmail, dueLabel } = await import("./email-templates.ts");
  const e = reminderEmail({
    to: "s@uni.edu",
    base: "https://lms.app",
    token: "tok",
    items: [
      { kind: "quiz", courseCode: "CSC301", title: "Quiz <2>", dueAt: "2026-12-07T15:00:00Z", path: "/learn/c1/assessments/q1" },
      { kind: "assignment", courseCode: "CSC305", title: "Essay", dueAt: "2026-12-07T09:00:00Z", path: "/learn/c2/assignments/a1" },
    ],
  });
  assert.equal(e.subject, "Due soon: 2 items in the next 24 hours");
  assert.ok(e.html.indexOf("Submit assignment Essay") < e.html.indexOf("Take quiz Quiz &lt;2&gt;"), "soonest first, escaped");
  assert.ok(e.html.includes("https://lms.app/learn/c2/assignments/a1"));
  assert.equal(e.unsubscribeUrl, "https://lms.app/unsubscribe/tok?kind=reminders");
  assert.ok(e.text.includes(`due ${dueLabel("2026-12-07T09:00:00Z")}`));
  assert.ok(dueLabel("2026-12-07T09:00:00Z").includes("10:00"), "shown in Lagos time (UTC+1)");
  const one = reminderEmail({ to: "s@uni.edu", base: "https://lms.app", token: "t", items: [{ kind: "peer_review", courseCode: "CSC301", title: "Essay", dueAt: "2026-12-07T09:00:00Z", path: "/x" }] });
  assert.equal(one.subject, "Due soon: [CSC301] Essay");
  assert.ok(one.html.includes("Write your peer reviews for Essay"));
});
