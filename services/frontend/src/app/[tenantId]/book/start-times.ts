import { tzOffset } from "@date-fns/tz";

export type Slot = {
  startsAt: Date;
  endsAt: Date;
  frequency: "once" | "daily" | "weekly" | "monthly" | "yearly";
};
export type OpeningHours = {
  timezone: string;
  openingSlots: Slot[];
  closingSlots: Slot[];
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const STEP = 30 * MINUTE;
const LONGEST_STEP = {
  daily: DAY,
  weekly: 7 * DAY,
  monthly: 31 * DAY,
  yearly: 366 * DAY,
};

/**
 * When an activity can start on a day, every half hour in the location's timezone.
 * Only a help for choosing: the API checks the same rules (api/opening.py) and has the last word.
 */
export function startTimes(
  { timezone, openingSlots, closingSlots }: OpeningHours,
  day: Date,
  durationMinutes: number,
  now: number,
): Date[] {
  const duration = durationMinutes * MINUTE;
  const midnight = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const from = toInstant(midnight, timezone);
  const to = toInstant(midnight + DAY, timezone) + duration;
  const around = (slots: Slot[]) =>
    slots
      .flatMap((slot) => periods(slot, timezone, from, to))
      .sort(([a], [b]) => a - b);
  const opening = around(openingSlots);
  const closing = around(closingSlots);

  const starts: Date[] = [];
  for (let clock = midnight; clock < midnight + DAY; clock += STEP) {
    const start = toInstant(clock, timezone);
    // An hour that does not exist, because the clock goes forward.
    if (toClock(start, timezone) !== clock) continue;

    const end = start + duration;
    // shortcut: a year, as guests cannot read the tenant's max_days_ahead. Use that once they can.
    if (start <= now || start >= now + 365 * DAY) continue;
    if (closing.some(([closes, opens]) => closes < end && opens > start))
      continue;

    let openUntil = start;
    for (const [opens, closes] of opening)
      if (opens <= openUntil) openUntil = Math.max(openUntil, closes);
    if (openUntil >= end) starts.push(new Date(start));
  }
  return starts;
}

/** The start and end of each time that a slot takes place around the given period. */
function periods(
  { startsAt, endsAt, frequency }: Slot,
  timezone: string,
  from: number,
  to: number,
): [number, number][] {
  if (frequency === "once") return [[+startsAt, +endsAt]];

  const step = LONGEST_STEP[frequency];
  // A slot that lasts longer than its step never stops, so its exact end does not matter.
  const slotEnds = Math.min(+endsAt, +startsAt + 2 * step);
  const first = toClock(+startsAt, timezone);
  const length = toClock(slotEnds, timezone) - first;

  const found: [number, number][] = [];
  // Skips those that are long past.
  let number = Math.max(0, Math.floor((from - slotEnds) / step));
  for (; ; number++) {
    const clock = new Date(first);
    if (frequency === "monthly")
      clock.setUTCMonth(clock.getUTCMonth() + number);
    else if (frequency === "yearly")
      clock.setUTCFullYear(clock.getUTCFullYear() + number);
    else clock.setTime(first + number * step);

    const start = toInstant(+clock, timezone);
    if (start >= to) return found;
    // A date such as 31 April does not exist, so the slot skips that month.
    const byDate = frequency === "monthly" || frequency === "yearly";
    if (!byDate || clock.getUTCDate() === new Date(first).getUTCDate())
      found.push([start, toInstant(+clock + length, timezone)]);
  }
}

// What the clock on the wall shows, written as if it were UTC. Not with TZDate: around a clock
// change its result depends on the timezone of the visitor's computer.
function toClock(instant: number, timezone: string): number {
  return instant + tzOffset(timezone, new Date(instant)) * MINUTE;
}

/** When the clock shows this time: the first if that is twice, a later time if it is never. */
function toInstant(clock: number, timezone: string): number {
  const before = clock - tzOffset(timezone, new Date(clock - DAY)) * MINUTE;
  const after = clock - tzOffset(timezone, new Date(clock + DAY)) * MINUTE;
  return toClock(before, timezone) !== clock &&
    toClock(after, timezone) === clock
    ? after
    : before;
}
