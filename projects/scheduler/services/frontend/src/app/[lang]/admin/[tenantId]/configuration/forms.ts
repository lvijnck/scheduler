import type { ActivityCreate } from "@/api/generated";

const text = (form: FormData, field: string) =>
  String(form.get(field) ?? "").trim();

/** Null when nothing was typed, because Number("") is 0. */
const number = (form: FormData, field: string) =>
  text(form, field) === "" ? null : Number(text(form, field));

/** What is missing becomes NaN, which the API refuses. */
export const readActivity = (form: FormData): ActivityCreate => ({
  name: text(form, "name"),
  durationMinutes: number(form, "duration") ?? NaN,
  // Empty is not the same as free, see api.yaml.
  basePrice: number(form, "basePrice"),
  pricePerPerson: number(form, "pricePerPerson"),
});

export const readResource = (form: FormData) => ({
  name: text(form, "name"),
  minCapacity: number(form, "min") ?? NaN,
  maxCapacity: number(form, "max") ?? NaN,
});
