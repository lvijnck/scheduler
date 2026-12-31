import assert from "node:assert/strict";
import { test } from "node:test";
import { readActivity, readResource } from "./forms.ts";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

test("an empty price is unknown, and zero is free", () => {
  assert.deepEqual(
    readActivity(
      form({
        name: " Quiz ",
        duration: "60",
        basePrice: "",
        pricePerPerson: "0",
      }),
    ),
    { name: "Quiz", durationMinutes: 60, basePrice: null, pricePerPerson: 0 },
  );
});

test("a missing number is never zero", () => {
  assert.deepEqual(readResource(form({ name: "Arena", min: "", max: "8" })), {
    name: "Arena",
    minCapacity: NaN,
    maxCapacity: 8,
  });
});
