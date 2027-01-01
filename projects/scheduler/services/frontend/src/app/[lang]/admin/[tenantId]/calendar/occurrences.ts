import { Temporal } from "temporal-polyfill";
import type { ClosingSlotRead } from "@/api/generated";

type Slot = Pick<ClosingSlotRead, "startsAt" | "endsAt" | "frequency">;

const DAY = 24 * 60 * 60 * 1000;
/** The unit of each frequency, and the most days that it can take. */
const STEPS = {
  daily: ["days", 1],
  weekly: ["weeks", 7],
  monthly: ["months", 31],
  yearly: ["years", 366],
} as const;

/** Each time that a slot takes place in the period, like periods() in opening.py of the API. */
export function occurrences(
  slot: Slot,
  timeZone: string,
  from: number,
  until: number,
) {
  const local = (time: Date) =>
    Temporal.Instant.fromEpochMilliseconds(time.getTime()).toZonedDateTimeISO(
      timeZone,
    );
  const { startsAt, endsAt, frequency } = slot;
  const found: { startsAt: Date; endsAt: Date }[] = [];
  const add = (start: number, end: number) => {
    if (start < until && end > from)
      found.push({ startsAt: new Date(start), endsAt: new Date(end) });
  };
  if (frequency === "once") {
    add(startsAt.getTime(), endsAt.getTime());
    return found;
  }
  const [unit, days] = STEPS[frequency];
  const first = local(startsAt);
  // In local time, so it ends at the same hour when the clock changes.
  const length = first.toPlainDateTime().until(local(endsAt).toPlainDateTime());
  // Skips those that are long past.
  const skip = Math.floor((from - endsAt.getTime()) / (days * DAY));
  for (let number = Math.max(0, skip); ; number++) {
    const start = first.add({ [unit]: number });
    if (start.epochMilliseconds >= until) return found;
    // A date that does not exist, such as 31 April, is skipped.
    if ((unit === "months" || unit === "years") && start.day !== first.day)
      continue;
    add(
      start.epochMilliseconds,
      start.toPlainDateTime().add(length).toZonedDateTime(timeZone)
        .epochMilliseconds,
    );
  }
}
