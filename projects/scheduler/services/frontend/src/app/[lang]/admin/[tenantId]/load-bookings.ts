import "server-only";
import {
  type BookingRead,
  BookingsApi,
  type Configuration,
} from "@/api/generated";

/** The number of bookings of a location, and the latest 100, or more if needed to have all since a time. */
export async function loadBookings(
  api: Configuration,
  tenantId: string,
  locationId: string,
  since = Infinity,
) {
  const items: BookingRead[] = [];
  let total = 0;
  // shortcut: reads every later booking too, 100 at a time. Filter on dates in the API when that gets slow.
  for (let page = 1, pages = 1; page <= pages; page++) {
    const result = await new BookingsApi(api).listBookings({
      tenantId,
      locationId,
      sort: "-starts_at",
      size: 100,
      page,
    });
    ({ total, pages } = result);
    items.push(...result.items);
    const last = result.items.at(-1);
    if (!last || last.startsAt.getTime() < since) break;
  }
  return { total, items };
}
