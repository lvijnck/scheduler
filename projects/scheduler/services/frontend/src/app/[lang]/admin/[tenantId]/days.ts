/** The day in the time zone, as in the URL of the calendar: "2027-01-04". */
export const dayOf = (time: Date, timeZone: string) =>
  time.toLocaleDateString("sv-SE", { timeZone });

/** So many days, starting with the given one. */
export const daysFrom = (day: string, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const date = new Date(`${day}T00:00Z`);
    date.setUTCDate(date.getUTCDate() + index);
    return date.toISOString().slice(0, 10);
  });
