import assert from "node:assert/strict";
import { test } from "node:test";

import { formatVideoTime, videoClock } from "./video-clock.ts";

test("formats video times", () => {
  assert.equal(formatVideoTime(0), "0:00");
  assert.equal(formatVideoTime(75.9), "1:15");
  assert.equal(formatVideoTime(3723), "1:02:03");
  assert.equal(formatVideoTime(-5), "0:00");
});

test("the clock reads and seeks the registered video only", () => {
  assert.equal(videoClock.now(), null);
  assert.equal(videoClock.seek(10), false);
  let at = 12.7;
  const api = { getCurrentTime: () => at, getDuration: () => 100, seekTo: (s: number) => (at = s) };
  videoClock.set(api);
  assert.equal(videoClock.now(), 12);
  assert.equal(videoClock.seek(40), true);
  assert.equal(videoClock.now(), 40);
  videoClock.clear({ ...api });
  assert.equal(videoClock.now(), 40, "clearing another player leaves this one");
  videoClock.clear(api);
  assert.equal(videoClock.now(), null);
});
