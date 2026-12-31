import type { Configuration } from "@/api/generated";
import type { getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { activityNames } from "../activity-names";
import { dayOf } from "../days";
import { loadBookings } from "../load-bookings";
import { PageHeader } from "../page-header";
import { BookingsCalendar } from "./bookings-calendar";
import { visibleHours } from "./hours";
import { VIEWS } from "./views";

const DAY = 24 * 60 * 60 * 1000;

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  api: Configuration;
  tenantId: string;
  /** At least one. */
  locations: Location[];
  /** The one it is about. Without it, each booking tells its location. */
  location?: Location;
  query: Record<string, string | string[] | undefined>;
};

/** The bookings of the locations in one calendar. */
export async function CalendarPanel({
  api,
  tenantId,
  locations,
  location,
  query,
}: Props) {
  const { admin: t, locale } = await getDictionary();
  // shortcut: one time zone for the whole calendar. Show it per booking when a company has locations in several.
  const timeZone = locations[0].timezone;
  const view = VIEWS.find((view) => view === query.view) ?? VIEWS[0];
  const date =
    typeof query.date === "string" &&
    /^2\d{3}-\d\d-\d\d$/.test(query.date) &&
    !Number.isNaN(Date.parse(query.date))
      ? query.date
      : dayOf(new Date(), timeZone);
  // Enough for every view that contains the date: a month view also shows days of the months around it.
  const from = Date.parse(date) - 45 * DAY;
  const until = Date.parse(date) + 45 * DAY;
  // Per location, because only owners may list the bookings of all locations at once.
  const [names, ...loaded] = await Promise.all([
    activityNames(api, tenantId),
    ...locations.map(({ id }) => loadBookings(api, tenantId, id, from)),
  ]);
  const found = loaded.map(({ items }) =>
    items.filter(
      ({ startsAt, endsAt }) =>
        endsAt.getTime() > from && startsAt.getTime() < until,
    ),
  );
  return (
    <>
      <PageHeader
        tenantId={tenantId}
        location={location}
        title={t.bookings}
        withViews
      />
      <BookingsCalendar
        locale={locale}
        timeZone={timeZone}
        date={date}
        view={view}
        hours={visibleHours(
          [
            ...locations.flatMap(({ openingSlots }) => openingSlots),
            ...found.flat(),
          ],
          timeZone,
        )}
        events={locations.flatMap(({ name, color }, index) =>
          found[index].map((booking) => ({
            id: booking.id,
            color,
            start: booking.startsAt.toISOString(),
            end: booking.endsAt.toISOString(),
            title: [
              !location && name,
              booking.name,
              names.get(booking.activityId),
              t.guestCount.replace("{count}", String(booking.people)),
            ]
              .filter(Boolean)
              .join(" · "),
          })),
        )}
      />
    </>
  );
}
