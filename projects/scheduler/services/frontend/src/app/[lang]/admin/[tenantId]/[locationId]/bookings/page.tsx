import { getLocationAdmin } from "@/lib/admin";
import { BookingsPanel } from "../../bookings/bookings-panel";

// See ../../../page.tsx.
export const instant = false;

export default async function LocationBookingsPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/[locationId]/bookings">) {
  const { tenantId, locationId } = await params;
  const { api, location } = await getLocationAdmin(tenantId, locationId);
  return (
    <BookingsPanel
      api={api}
      tenantId={tenantId}
      locations={[location]}
      location={location}
    />
  );
}
