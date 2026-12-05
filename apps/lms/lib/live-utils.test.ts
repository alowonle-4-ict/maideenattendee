import assert from "node:assert/strict";
import { test } from "node:test";

import { liveState, parseMeetingUrl } from "./live-utils.ts";

test("accepts Zoom and Google Meet links and detects the provider", () => {
  for (const [url, provider] of [
    ["https://us02web.zoom.us/j/81234567890?pwd=abc", "zoom"],
    ["https://zoom.us/j/81234567890", "zoom"],
    ["https://university.zoom.us/my/drbello", "zoom"],
    ["https://meet.google.com/abc-defg-hij", "google_meet"],
    ["  https://meet.google.com/xyz-abcd-efg  ", "google_meet"],
  ] as const) {
    const parsed = parseMeetingUrl(url);
    assert.ok(parsed.ok, url);
    assert.equal(parsed.provider, provider, url);
  }
});

test("rejects other sites, plain http and malformed links", () => {
  for (const url of [
    "http://zoom.us/j/81234567890",
    "https://zoom.us.evil.example/j/123",
    "https://evilzoom.us/j/123",
    "https://zoom.us/pricing",
    "https://meet.google.com/not-a-real-code",
    "https://teams.microsoft.com/l/meetup-join/abc",
    "zoom.us/j/123",
    "",
  ]) {
    assert.equal(parseMeetingUrl(url).ok, false, url);
  }
});

test("join window opens 15 minutes early and closes at the end", () => {
  const start = "2026-12-05T10:00:00.000Z";
  const at = (iso: string) => liveState(start, 60, Date.parse(iso));
  assert.equal(at("2026-12-05T09:44:00.000Z"), "upcoming");
  assert.equal(at("2026-12-05T09:45:00.000Z"), "joinable");
  assert.equal(at("2026-12-05T10:30:00.000Z"), "joinable");
  assert.equal(at("2026-12-05T11:00:00.000Z"), "joinable");
  assert.equal(at("2026-12-05T11:00:01.000Z"), "ended");
});
