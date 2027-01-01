import assert from "node:assert/strict";
import { test } from "node:test";
import { dayOf, daysFrom } from "./days.ts";

test("a day is the one in the time zone", () => {
  const time = new Date("2026-12-31T23:30Z");
  assert.equal(dayOf(time, "Europe/Brussels"), "2027-01-01");
  assert.equal(dayOf(time, "UTC"), "2026-12-31");
});

test("days go on in the next month, also when the clock changes", () => {
  assert.deepEqual(daysFrom("2027-03-27", 6), [
    "2027-03-27",
    "2027-03-28",
    "2027-03-29",
    "2027-03-30",
    "2027-03-31",
    "2027-04-01",
  ]);
});
