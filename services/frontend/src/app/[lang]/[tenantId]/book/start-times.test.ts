import assert from "node:assert/strict";
import { test } from "node:test";
import { startTimes, type OpeningHours, type Slot } from "./start-times.ts";

// Times are in Amsterdam, which is one hour ahead of UTC in winter.
const slot = (
  startsAt: string,
  endsAt: string,
  frequency: Slot["frequency"] = "weekly",
): Slot => ({
  startsAt: new Date(`${startsAt}+01:00`),
  endsAt: new Date(`${endsAt}+01:00`),
  frequency,
});
const hours = (
  openingSlots: Slot[],
  closingSlots: Slot[] = [],
): OpeningHours => ({
  timezone: "Europe/Amsterdam",
  openingSlots,
  closingSlots,
});
const NOW = Date.UTC(2027, 0, 1);
const monday = new Date(2027, 0, 4);
const always = slot("2026-12-07T00:00", "2026-12-08T00:00", "daily");
const times = (
  location: OpeningHours,
  day: Date,
  duration: number,
  now = NOW,
  maxDaysAhead = 365,
) =>
  startTimes(location, day, duration, now, maxDaysAhead).map((d) =>
    d.toLocaleTimeString("en-GB", {
      timeZone: location.timezone,
      timeStyle: "short",
    }),
  );

test("the whole activity fits before closing time", () => {
  const open = hours([slot("2026-12-07T09:00", "2026-12-07T11:00")]);
  assert.deepEqual(times(open, monday, 90), ["09:00", "09:30"]);
  assert.deepEqual(times(open, new Date(2027, 0, 5), 90), []);
});

test("slots that touch count as one, also past midnight", () => {
  const night = hours([
    slot("2026-12-06T22:00", "2026-12-07T00:00"),
    slot("2026-12-07T00:00", "2026-12-07T01:00"),
  ]);
  const sunday = new Date(2027, 0, 3);
  assert.deepEqual(times(night, sunday, 120), ["22:00", "22:30", "23:00"]);
  assert.deepEqual(times(night, monday, 60), ["00:00"]);
});

test("a slot takes place once, or skips the months without its date", () => {
  const open = (frequency: Slot["frequency"]) =>
    hours([slot("2027-01-31T09:00", "2027-01-31T10:00", frequency)]);
  const on = (month: number, date: number) => new Date(2027, month, date);
  assert.deepEqual(times(open("once"), on(0, 31), 60), ["09:00"]);
  assert.deepEqual(times(open("once"), on(2, 31), 60), []);
  assert.deepEqual(times(open("monthly"), on(2, 31), 60), ["09:00"]);
  assert.deepEqual(times(open("monthly"), on(2, 3), 60), []);
});

test("closing slots, the past and more than a year ahead are left out", () => {
  const lunch = slot("2026-12-01T09:30", "2026-12-01T10:00", "daily");
  const open = hours([slot("2026-12-07T09:00", "2026-12-07T11:00")], [lunch]);
  assert.deepEqual(times(open, monday, 30), ["09:00", "10:00", "10:30"]);
  assert.deepEqual(times(open, monday, 30, Date.UTC(2027, 0, 4, 9)), ["10:30"]);
  assert.deepEqual(times(open, new Date(2028, 0, 3), 30), []);
});

test("opening hours keep their clock time in summer", () => {
  const open = hours([slot("2026-12-07T09:00", "2026-12-07T10:00")]);
  assert.deepEqual(times(open, new Date(2027, 6, 5), 60), ["09:00"]);
});

test("the hour that is skipped in spring cannot be booked", () => {
  const day = times(hours([always]), new Date(2027, 2, 28), 30);
  assert.equal(day.length, 46);
  assert.ok(!day.includes("02:00") && day.includes("03:00"));
});

test("the tenant decides how far ahead guests can book", () => {
  const open = hours([always]);
  assert.equal(times(open, monday, 60, NOW, 4).length, 48);
  // It is 01:00 there now, so the limit is Monday at 01:00.
  assert.deepEqual(times(open, monday, 60, NOW, 3), ["00:00", "00:30"]);
});
