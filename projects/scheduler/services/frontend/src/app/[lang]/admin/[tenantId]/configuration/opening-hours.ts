import { Temporal } from "temporal-polyfill";
import type {
  ClosingSlotCreate,
  OpeningSlotCreate,
  OpeningSlotRead,
} from "@/api/generated";

type Slot = Pick<OpeningSlotRead, "startsAt" | "endsAt" | "frequency">;

const local = (time: Date, timeZone: string) =>
  Temporal.Instant.fromEpochMilliseconds(time.getTime()).toZonedDateTimeISO(
    timeZone,
  );

/**
 * What the form shows for a slot. `when` is a day of the week, with 1 for Monday, or else the frequency.
 * shortcut: a slot is shorter than a day. Add an end date when a location stays open for longer.
 */
export function formValues(slot: Slot, timeZone: string) {
  const start = local(slot.startsAt, timeZone);
  const time = (date: Temporal.ZonedDateTime) =>
    date.toPlainTime().toString({ smallestUnit: "minute" });
  return {
    when:
      slot.frequency === "weekly" ? String(start.dayOfWeek) : slot.frequency,
    from: time(start),
    until: time(local(slot.endsAt, timeZone)),
  };
}

/** The slot from the form. It keeps the date of `existing`, and a new one starts today. */
export function readOpeningSlot(
  form: FormData,
  timeZone: string,
  existing?: Slot,
): Required<OpeningSlotCreate> {
  const when = String(form.get("when"));
  const from = Temporal.PlainTime.from(String(form.get("from")));
  const until = Temporal.PlainTime.from(String(form.get("until")));
  const first = (
    existing
      ? local(existing.startsAt, timeZone)
      : Temporal.Now.zonedDateTimeISO(timeZone)
  ).toPlainDate();
  const weekday = /^[1-7]$/.test(when) ? Number(when) : undefined;
  const day = weekday
    ? first.add({ days: (weekday - first.dayOfWeek + 7) % 7 })
    : first;
  // Until midnight or later is on the next day.
  const lastDay =
    Temporal.PlainTime.compare(until, from) > 0 ? day : day.add({ days: 1 });
  const at = (date: Temporal.PlainDate, plainTime: Temporal.PlainTime) =>
    new Date(date.toZonedDateTime({ timeZone, plainTime }).epochMilliseconds);
  return {
    startsAt: at(day, from),
    endsAt: at(lastDay, until),
    frequency: weekday
      ? "weekly"
      : existing?.frequency === when
        ? existing.frequency
        : "daily",
  };
}

/** What the form shows for a period that a location is closed: local times, such as 2027-01-04T15:00. */
export const closingFormValues = (slot: Slot, timeZone: string) => {
  const time = (date: Date) =>
    local(date, timeZone)
      .toPlainDateTime()
      .toString({ smallestUnit: "minute" });
  return {
    frequency: slot.frequency,
    from: time(slot.startsAt),
    until: time(slot.endsAt),
  };
};

/** The most days that a period can last before it starts again. */
const LONGEST = {
  once: Infinity,
  daily: 1,
  weekly: 7,
  monthly: 28,
  yearly: 365,
};

/** Undefined when it ends before it starts, or repeats before it ends: then the location would never open again. */
export function readClosingSlot(
  form: FormData,
  timeZone: string,
): Required<ClosingSlotCreate> | undefined {
  const frequency = String(form.get("frequency")) as keyof typeof LONGEST;
  const from = Temporal.PlainDateTime.from(String(form.get("from")));
  const until = Temporal.PlainDateTime.from(String(form.get("until")));
  const days = from.until(until).total("days");
  if (!(days > 0 && days < LONGEST[frequency])) return;
  const at = (time: Temporal.PlainDateTime) =>
    new Date(time.toZonedDateTime(timeZone).epochMilliseconds);
  return { startsAt: at(from), endsAt: at(until), frequency };
}
