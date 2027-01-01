import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleHours } from "./hours.ts";

const hours = (...periods: [string, string][]) =>
  visibleHours(
    periods.map(([startsAt, endsAt]) => ({
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
    })),
    "Europe/Brussels",
  );

test("shows the hours of all periods, in the time zone of the location", () => {
  assert.deepEqual(
    hours(
      ["2026-01-05T09:00Z", "2026-01-05T21:00Z"],
      ["2026-01-09T21:00Z", "2026-01-09T21:30Z"],
    ),
    [10, 23],
  );
});

test("until midnight is until 24, and past midnight or nothing is the whole day", () => {
  assert.deepEqual(hours(["2026-01-05T17:00Z", "2026-01-05T23:00Z"]), [18, 24]);
  assert.deepEqual(hours(["2026-01-05T17:00Z", "2026-01-06T01:00Z"]), [0, 24]);
  assert.deepEqual(hours(), [0, 24]);
});
