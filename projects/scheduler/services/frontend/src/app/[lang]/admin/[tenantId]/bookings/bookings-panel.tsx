import type { Configuration } from "@/api/generated";
import type { getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { activityNames } from "../activity-names";
import { loadBookings } from "../load-bookings";
import { PageHeader } from "../page-header";
import { BookingsTable } from "./bookings-table";

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  api: Configuration;
  tenantId: string;
  locations: Location[];
  /** The one it is about. Without it, the table has a column for the location. */
  location?: Location;
};

export async function BookingsPanel({
  api,
  tenantId,
  locations,
  location,
}: Props) {
  const { admin: t, locale } = await getDictionary();
  // shortcut: the 100 latest bookings per location. Let the API do the paging when a location has more.
  const [names, ...loaded] = await Promise.all([
    activityNames(api, tenantId),
    ...locations.map(({ id }) => loadBookings(api, tenantId, id)),
  ]);
  const bookings = locations
    .flatMap(({ name, timezone }, index) =>
      loaded[index].items.map((booking) => ({
        ...booking,
        location: name,
        timezone,
      })),
    )
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
  return (
    <>
      <PageHeader tenantId={tenantId} location={location} title={t.bookings} />
      <BookingsTable
        t={t}
        withLocation={!location}
        bookings={bookings.map((booking) => ({
          id: booking.id,
          customer: booking.name,
          start: booking.startsAt.toLocaleString(locale, {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: booking.timezone,
          }),
          activity: names.get(booking.activityId) ?? "—",
          location: booking.location,
          guests: booking.people,
          price:
            booking.price?.toLocaleString(locale, {
              style: "currency",
              currency: "EUR",
            }) ?? "—",
        }))}
      />
    </>
  );
}
