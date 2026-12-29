import assert from "node:assert/strict";
import { test } from "node:test";
import { iso, nearestDay } from "./days.ts";

const range: [Date, Date] = [new Date(2026, 11, 29), new Date(2027, 2, 15)];
const months: Record<string, string[]> = {
  "2026-12": ["2026-12-30"],
  "2027-01": [],
  "2027-02": ["2027-02-01", "2027-02-03"],
  "2027-03": [],
};
const nearest = (from: Date, step: 1 | -1, loaded = months) => {
  const asked: string[] = [];
  const day = nearestDay(from, step, range, (month) => {
    asked.push(iso(month).slice(0, 7));
    return loaded[asked.at(-1)!];
  });
  return [day && iso(day), asked];
};

test("the nearest day skips closed days and months", () => {
  const february = new Date(2027, 1, 1);
  assert.deepEqual(nearest(february, 1), ["2027-02-03", ["2027-02"]]);
  assert.deepEqual(nearest(february, -1), [
    "2026-12-30",
    ["2027-02", "2027-01", "2026-12"],
  ]);
});

test("it stays between today and the last day", () => {
  assert.deepEqual(nearest(new Date(2026, 11, 30), -1), [
    undefined,
    ["2026-12"],
  ]);
  assert.deepEqual(nearest(new Date(2027, 1, 3), 1), [
    undefined,
    ["2027-02", "2027-03"],
  ]);
  // Yesterday can be in a month that is over.
  assert.deepEqual(nearest(new Date(2026, 10, 30), 1), [
    "2026-12-30",
    ["2026-12"],
  ]);
});

test("it waits for a month that is still loading", () => {
  const loaded = { "2026-12": months["2026-12"] };
  assert.deepEqual(nearest(new Date(2026, 11, 30), 1, loaded), [
    undefined,
    ["2026-12", "2027-01"],
  ]);
});
