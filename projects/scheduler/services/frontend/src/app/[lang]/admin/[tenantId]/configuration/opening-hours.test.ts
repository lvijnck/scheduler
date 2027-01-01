import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closingFormValues,
  formValues,
  readClosingSlot,
  readOpeningSlot,
} from "./opening-hours.ts";

const ZONE = "Europe/Brussels";
const read = (
  when: string,
  from: string,
  until: string,
  existing?: Parameters<typeof readOpeningSlot>[2],
) => {
  const form = new FormData();
  form.set("when", when);
  form.set("from", from);
  form.set("until", until);
  const slot = readOpeningSlot(form, ZONE, existing);
  return [
    slot.startsAt.toISOString(),
    slot.endsAt.toISOString(),
    slot.frequency,
  ];
};
const friday = {
  startsAt: new Date("2026-01-09T21:00Z"),
  endsAt: new Date("2026-01-09T22:00Z"),
  frequency: "weekly",
} as const;

test("shows a slot in the time zone of the location, and saves it unchanged", () => {
  const values = formValues(friday, ZONE);
  assert.deepEqual(values, { when: "5", from: "22:00", until: "23:00" });
  assert.deepEqual(read(values.when, values.from, values.until, friday), [
    "2026-01-09T21:00:00.000Z",
    "2026-01-09T22:00:00.000Z",
    "weekly",
  ]);
});

test("another day is the first one after it", () => {
  assert.deepEqual(read("1", "10:00", "12:00", friday), [
    "2026-01-12T09:00:00.000Z",
    "2026-01-12T11:00:00.000Z",
    "weekly",
  ]);
});

test("until midnight or later ends on the next day", () => {
  assert.equal(
    read("5", "18:00", "00:00", friday)[1],
    "2026-01-09T23:00:00.000Z",
  );
  assert.equal(
    read("5", "18:00", "02:00", friday)[1],
    "2026-01-10T01:00:00.000Z",
  );
});

test("a slot that the form cannot make keeps its date and frequency", () => {
  const yearly = { ...friday, frequency: "yearly" } as const;
  assert.deepEqual(read("yearly", "10:00", "12:00", yearly), [
    "2026-01-09T09:00:00.000Z",
    "2026-01-09T11:00:00.000Z",
    "yearly",
  ]);
  assert.equal(read("daily", "10:00", "12:00", yearly)[2], "daily");
});

const close = (frequency: string, from: string, until: string) => {
  const form = new FormData();
  form.set("frequency", frequency);
  form.set("from", from);
  form.set("until", until);
  return readClosingSlot(form, ZONE);
};

test("closes for several days, in the time zone of the location", () => {
  const slot = close("once", "2027-03-27T00:00", "2027-03-29T23:59");
  // The clock changes on 28 March.
  assert.deepEqual(slot, {
    startsAt: new Date("2027-03-26T23:00Z"),
    endsAt: new Date("2027-03-29T21:59Z"),
    frequency: "once",
  });
  assert.deepEqual(closingFormValues(slot!, ZONE), {
    frequency: "once",
    from: "2027-03-27T00:00",
    until: "2027-03-29T23:59",
  });
});

test("refuses to close backwards, or forever", () => {
  assert.equal(
    close("once", "2027-01-04T17:00", "2027-01-04T15:00"),
    undefined,
  );
  assert.equal(
    close("daily", "2027-07-01T00:00", "2027-07-15T23:59"),
    undefined,
  );
  assert.equal(
    close("wrong", "2027-07-01T00:00", "2027-07-01T23:59"),
    undefined,
  );
  assert.ok(close("yearly", "2027-07-01T00:00", "2027-07-15T23:59"));
});
