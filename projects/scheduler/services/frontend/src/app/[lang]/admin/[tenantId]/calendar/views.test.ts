import assert from "node:assert/strict";
import { test } from "node:test";
import { periodOf, periodTitle } from "./views.ts";

test("a week runs from Monday, also for a Sunday and in a new year", () => {
  const week = {
    start: "2026-12-28",
    previous: "2026-12-21",
    next: "2027-01-04",
  };
  assert.deepEqual(periodOf("timeGridWeek", "2026-12-28"), week);
  assert.deepEqual(periodOf("timeGridWeek", "2027-01-03"), week);
});

test("the month after 31 January is February", () => {
  assert.deepEqual(periodOf("dayGridMonth", "2027-01-31"), {
    start: "2027-01-01",
    previous: "2026-12-01",
    next: "2027-02-01",
  });
});

test("a day goes to the days around it", () => {
  assert.deepEqual(periodOf("timeGridDay", "2027-03-01"), {
    start: "2027-03-01",
    previous: "2027-02-28",
    next: "2027-03-02",
  });
});

test("the title tells the period", () => {
  assert.match(
    periodTitle("timeGridWeek", "2027-01-06", "nl"),
    /^4\D+10 jan 2027$/,
  );
  assert.equal(periodTitle("dayGridMonth", "2027-01-06", "nl"), "januari 2027");
  assert.equal(periodTitle("timeGridDay", "2027-01-04", "nl"), "ma 4 jan 2027");
});
