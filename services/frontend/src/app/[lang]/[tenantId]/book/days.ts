/** The date as the API writes it, such as "2027-01-04". */
export const iso = (day: Date) =>
  [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

/**
 * The nearest day after (1) or before (-1) the given one that can be booked, from `first` to `last`.
 * `daysIn` gives the days of a month, or nothing while they load: then there is no answer yet.
 */
export function nearestDay(
  from: Date,
  step: 1 | -1,
  [first, last]: [Date, Date],
  daysIn: (month: Date) => string[] | undefined,
): Date | undefined {
  const start = from < first ? first : from;
  for (
    let month = new Date(start.getFullYear(), start.getMonth());
    iso(month).slice(0, 7) >= iso(first).slice(0, 7) && month <= last;
    month = new Date(month.getFullYear(), month.getMonth() + step)
  ) {
    const days = daysIn(month);
    if (!days) return;
    const found =
      step === 1
        ? days.find((day) => day > iso(from))
        : days.findLast((day) => day < iso(from));
    if (found) return new Date(`${found}T00:00`);
  }
}
