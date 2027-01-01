import type { Configuration } from "@/api/generated";
import type { getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { activityNames } from "../activity-names";
import { BookingsTable } from "../bookings-table";
import { loadBookings } from "../load-bookings";
import { PageHeader } from "../page-header";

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
  const { admin: t } = await getDictionary();
  // shortcut: the 100 latest bookings per location. Let the API do the paging, searching and sorting when a location has more.
  const [names, ...loaded] = await Promise.all([
    activityNames(api, tenantId),
    ...locations.map(({ id }) => loadBookings(api, tenantId, id)),
  ]);
  const bookings = locations.flatMap((location, index) =>
    loaded[index].items.map((booking) => ({
      ...booking,
      location,
      activity: names.get(booking.activityId) ?? "—",
    })),
  );
  return (
    <>
      <PageHeader
        tenantId={tenantId}
        location={location}
        title={t.bookings}
        withViews
      />
      <BookingsTable
        tenantId={tenantId}
        title={t.allBookings}
        text={t.allBookingsText}
        empty={t.noBookings}
        withLocation={!location}
        withColumnMenu
        manage
        bookings={bookings}
      />
    </>
  );
}
