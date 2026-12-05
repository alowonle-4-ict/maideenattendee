import assert from "node:assert/strict";
import { test } from "node:test";

import { fromLagosInput, toLagosInput } from "./lagos-time.ts";

test("datetime-local values are read as Lagos time (UTC+1)", () => {
  assert.equal(fromLagosInput("2026-12-05T09:00"), "2026-12-05T08:00:00.000Z");
  assert.equal(fromLagosInput("2026-01-01T00:30"), "2025-12-31T23:30:00.000Z");
});

test("round-trips back to the same input value", () => {
  for (const value of ["2026-12-05T09:00", "2026-06-30T23:59", "2027-01-01T00:00"]) {
    assert.equal(toLagosInput(fromLagosInput(value)), value);
  }
});

test("blank or malformed input gives null / empty", () => {
  assert.equal(fromLagosInput(""), null);
  assert.equal(fromLagosInput("tomorrow"), null);
  assert.equal(toLagosInput(null), "");
});
