import assert from "node:assert/strict";
import { test } from "node:test";
import { occurrences } from "./occurrences.ts";

const starts = (
  frequency: Parameters<typeof occurrences>[0]["frequency"],
  first: string,
  last: string,
  from: string,
  until: string,
) =>
  occurrences(
    { frequency, startsAt: new Date(first), endsAt: new Date(last) },
    "Europe/Brussels",
    Date.parse(from),
    Date.parse(until),
  ).map(({ startsAt, endsAt }) =>
    [startsAt, endsAt].map((time) => time.toISOString().slice(0, 16)).join("/"),
  );

test("one time, also when it started before the period", () => {
  const slot = ["once", "2027-01-01T00:00Z", "2027-01-10T00:00Z"] as const;
  assert.deepEqual(starts(...slot, "2027-01-05T00:00Z", "2027-02-01T00:00Z"), [
    "2027-01-01T00:00/2027-01-10T00:00",
  ]);
  assert.deepEqual(
    starts(...slot, "2027-01-10T00:00Z", "2027-02-01T00:00Z"),
    [],
  );
});

test("every week at the same local hour when the clock changes, years later", () => {
  assert.deepEqual(
    starts(
      "weekly",
      "2020-01-06T09:00Z",
      "2020-01-06T11:00Z",
      "2027-03-22T00:00Z",
      "2027-04-05T00:00Z",
    ),
    ["2027-03-22T09:00/2027-03-22T11:00", "2027-03-29T08:00/2027-03-29T10:00"],
  );
});

test("dates that do not exist are skipped", () => {
  assert.deepEqual(
    starts(
      "monthly",
      "2027-01-31T09:00Z",
      "2027-01-31T10:00Z",
      "2027-01-01T00:00Z",
      "2027-05-01T00:00Z",
    ),
    ["2027-01-31T09:00/2027-01-31T10:00", "2027-03-31T08:00/2027-03-31T09:00"],
  );
  assert.deepEqual(
    starts(
      "yearly",
      "2024-02-29T09:00Z",
      "2024-02-29T10:00Z",
      "2025-01-01T00:00Z",
      "2029-01-01T00:00Z",
    ),
    ["2028-02-29T09:00/2028-02-29T10:00"],
  );
});
