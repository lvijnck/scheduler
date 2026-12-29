import { TZDate } from "@date-fns/tz";

export type OpeningHours = {
  timezone: string;
  openingSlots: {
    opensDay: number;
    opensAt: string;
    closesDay: number;
    closesAt: string;
  }[];
  closingSlots: { startsAt: Date; endsAt: Date }[];
};

const MINUTE = 60_000;
const STEP = 30;
const YEAR = 365 * 24 * 60 * MINUTE;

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
  const at = (daysLater: number, minutes: number) =>
    new TZDate(
      day.getFullYear(),
      day.getMonth(),
      day.getDate() + daysLater,
      0,
      minutes,
      timezone,
    );
  const minutes = (time: string) => {
    const [hours, rest] = time.split(":").map(Number);
    return hours * 60 + rest;
  };

  // Slots and activities last at most a week, so these weeks cover everything.
  const monday = -((day.getDay() + 6) % 7);
  const periods = [-7, 0, 7, 14].flatMap((week) =>
    openingSlots.map((slot) => {
      const opens = slot.opensDay * 1440 + minutes(slot.opensAt);
      const closes = slot.closesDay * 1440 + minutes(slot.closesAt);
      const closingWeek = closes > opens ? week : week + 7;
      return [
        +at(monday + week + slot.opensDay - 1, minutes(slot.opensAt)),
        +at(monday + closingWeek + slot.closesDay - 1, minutes(slot.closesAt)),
      ];
    }),
  );
  periods.sort(([a], [b]) => a - b);

  const starts: Date[] = [];
  for (let minute = 0; minute < 1440; minute += STEP) {
    const local = at(0, minute);
    // An hour that does not exist, because the clock goes forward.
    if (local.getHours() * 60 + local.getMinutes() !== minute) continue;

    const start = +local;
    const end = start + durationMinutes * MINUTE;
    if (start <= now || start >= now + YEAR) continue;
    if (closingSlots.some((s) => +s.startsAt < end && +s.endsAt > start))
      continue;

    let openUntil = start;
    for (const [opens, closes] of periods)
      if (opens <= openUntil) openUntil = Math.max(openUntil, closes);
    if (openUntil >= end) starts.push(new Date(start));
  }
  return starts;
}
