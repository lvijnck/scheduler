import assert from "node:assert/strict";
import { test } from "node:test";
import { startTimes, type OpeningHours } from "./start-times.ts";

const slot = (
  opensDay: number,
  opensAt: string,
  closesDay: number,
  closesAt: string,
) => ({ opensDay, opensAt, closesDay, closesAt });
const hours = (
  openingSlots: OpeningHours["openingSlots"],
  closingSlots: OpeningHours["closingSlots"] = [],
): OpeningHours => ({
  timezone: "Europe/Amsterdam",
  openingSlots,
  closingSlots,
});
const NOW = Date.UTC(2027, 0, 1);
const monday = new Date(2027, 0, 4);
const times = (
  location: OpeningHours,
  day: Date,
  duration: number,
  now = NOW,
) =>
  startTimes(location, day, duration, now).map((d) =>
    d.toLocaleTimeString("en-GB", {
      timeZone: location.timezone,
      timeStyle: "short",
    }),
  );

test("the whole activity fits before closing time", () => {
  const nineToEleven = hours([slot(1, "09:00:00", 1, "11:00:00")]);
  assert.deepEqual(times(nineToEleven, monday, 90), ["09:00", "09:30"]);
  assert.deepEqual(times(nineToEleven, new Date(2027, 0, 5), 90), []);
  assert.equal(
    startTimes(nineToEleven, monday, 90, NOW)[0].toISOString(),
    "2027-01-04T08:00:00.000Z",
  );
});

test("slots that touch count as one, also past midnight and past Sunday", () => {
  const night = hours([
    slot(7, "22:00", 1, "00:00"),
    slot(1, "00:00", 1, "01:00"),
  ]);
  assert.deepEqual(times(night, new Date(2027, 0, 3), 120), [
    "22:00",
    "22:30",
    "23:00",
  ]);
  assert.deepEqual(times(night, monday, 60), ["00:00"]);
});

test("a slot that closes when it opens lasts a week", () => {
  const always = hours([slot(1, "00:00", 1, "00:00")]);
  assert.equal(times(always, monday, 48 * 60).length, 48);
});

test("closing slots, the past and more than a year ahead are left out", () => {
  const closed = {
    startsAt: new Date("2027-01-04T08:30Z"),
    endsAt: new Date("2027-01-04T09:00Z"),
  };
  const open = hours([slot(1, "09:00", 1, "11:00")], [closed]);
  assert.deepEqual(times(open, monday, 30), ["09:00", "10:00", "10:30"]);
  assert.deepEqual(times(open, monday, 30, Date.UTC(2027, 0, 4, 9)), ["10:30"]);
  assert.deepEqual(times(open, new Date(2028, 0, 3), 30), []);
});

test("the hour that is skipped in spring cannot be booked", () => {
  const always = hours([slot(1, "00:00", 1, "00:00")]);
  const day = times(always, new Date(2027, 2, 28), 30);
  assert.equal(day.length, 46);
  assert.ok(!day.includes("02:00") && day.includes("03:00"));
});
