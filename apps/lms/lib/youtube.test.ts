// Run with `npm test --workspace=@maideen/lms` (Node's built-in test runner,
// which runs TypeScript directly).
import assert from "node:assert/strict";
import { test } from "node:test";

import { parseYouTubeId } from "./youtube.ts";

const ID = "dQw4w9WgXcQ";

test("accepts the common URL forms", () => {
  for (const url of [
    ID,
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube-nocookie.com/embed/${ID}`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `youtube.com/watch?v=${ID}`,
    `  https://youtu.be/${ID}  `,
  ]) {
    assert.equal(parseYouTubeId(url), ID, url);
  }
});

test("rejects things that are not a single video", () => {
  for (const url of [
    "",
    "not a url",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/@channel",
    "https://vimeo.com/123456789",
    `https://evil.example/watch?v=${ID}`,
    "https://youtu.be/short",
    "https://www.youtube.com/watch?v=has spaces!",
  ]) {
    assert.equal(parseYouTubeId(url), null, url);
  }
});
