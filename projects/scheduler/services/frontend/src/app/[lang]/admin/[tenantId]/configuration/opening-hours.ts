import { Temporal } from "temporal-polyfill";
import type { OpeningSlotCreate, OpeningSlotRead } from "@/api/generated";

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
