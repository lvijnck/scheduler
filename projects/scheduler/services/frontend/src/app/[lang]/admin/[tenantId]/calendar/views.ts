/** FullCalendar's names. */
export const VIEWS = ["timeGridDay", "timeGridWeek", "dayGridMonth"] as const;
export type View = (typeof VIEWS)[number];

/** The first day that the view shows, and the first days of the periods before and after it. */
export function periodOf(view: View, day: string) {
  const at = (months: number, days: number) => {
    const date = new Date(`${day}T00:00Z`);
    if (view === "dayGridMonth")
      date.setUTCMonth(date.getUTCMonth() + months, 1);
    else date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const length = view === "timeGridWeek" ? 7 : 1;
  // Weeks start on Monday.
  const back =
    view === "timeGridWeek"
      ? (new Date(`${day}T00:00Z`).getUTCDay() + 6) % 7
      : 0;
  return {
    start: at(0, -back),
    previous: at(-1, -back - length),
    next: at(1, length - back),
  };
}

/** The period as a title: "4 – 10 jan 2027", "januari 2027" or "ma 4 jan 2027". */
export function periodTitle(view: View, day: string, locale: string) {
  const { start } = periodOf(view, day);
  const first = new Date(`${start}T00:00Z`);
  if (view === "dayGridMonth")
    return first.toLocaleDateString(locale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  const format = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    weekday: view === "timeGridDay" ? "short" : undefined,
    timeZone: "UTC",
  });
  const last = new Date(first);
  last.setUTCDate(last.getUTCDate() + 6);
  return view === "timeGridDay"
    ? format.format(first)
    : format.formatRange(first, last);
}
