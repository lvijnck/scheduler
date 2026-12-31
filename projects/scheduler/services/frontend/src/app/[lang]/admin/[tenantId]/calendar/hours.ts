const HOUR = 60 * 60 * 1000;

/** The whole hours of the day that contain all periods, in the time zone. The whole day if there are none. */
export function visibleHours(
  periods: { startsAt: Date; endsAt: Date }[],
  timeZone: string,
): [number, number] {
  const hour = (time: Date) =>
    Number(
      time.toLocaleString("en-GB", {
        hour: "2-digit",
        hourCycle: "h23",
        timeZone,
      }),
    );
  const spans = periods.map(({ startsAt, endsAt }) => {
    const first = hour(startsAt);
    const last = hour(new Date(endsAt.getTime() - 1)) + 1;
    const pastMidnight =
      last <= first || endsAt.getTime() - startsAt.getTime() >= 24 * HOUR;
    return pastMidnight ? [0, 24] : [first, last];
  });
  if (spans.length === 0) return [0, 24];
  return [
    Math.min(...spans.map(([first]) => first)),
    Math.max(...spans.map(([, last]) => last)),
  ];
}
