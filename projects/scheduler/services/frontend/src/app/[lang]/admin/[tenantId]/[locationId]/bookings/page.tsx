import { ActivitiesApi, BookingsApi } from "@/api/generated";
import { getLocationAdmin } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { BookingsTable } from "./bookings-table";

// See ../../../page.tsx.
export const instant = false;

export default async function BookingsPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/[locationId]/bookings">) {
  const { tenantId, locationId } = await params;
  const { api, location } = await getLocationAdmin(tenantId, locationId);
  const { admin: t, locale } = await getDictionary();
  const activitiesApi = new ActivitiesApi(api);
  // shortcut: the 100 latest bookings and 100 activities. Let the API do the paging when a location has more.
  const [bookings, activities, deletedActivities] = await Promise.all([
    new BookingsApi(api).listBookings({
      tenantId,
      locationId,
      sort: "-starts_at",
      size: 100,
    }),
    activitiesApi.listActivities({ tenantId, size: 100 }),
    // Bookings keep their activity after it is deleted.
    activitiesApi.listActivities({ tenantId, size: 100, deleted: true }),
  ]);
  const activityNames = new Map(
    [...activities.items, ...deletedActivities.items].map(({ id, name }) => [
      id,
      name,
    ]),
  );
  return (
    <div className="min-w-0 flex-1 rounded-xl bg-muted/50 p-4 md:p-10">
      <h1>{t.bookings}</h1>
      <BookingsTable
        t={t}
        bookings={bookings.items.map((booking) => ({
          id: booking.id,
          customer: booking.name,
          start: booking.startsAt.toLocaleString(locale, {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: location.timezone,
          }),
          activity: activityNames.get(booking.activityId) ?? "—",
          guests: booking.people,
          price:
            booking.price?.toLocaleString(locale, {
              style: "currency",
              currency: "EUR",
            }) ?? "—",
        }))}
      />
    </div>
  );
}
