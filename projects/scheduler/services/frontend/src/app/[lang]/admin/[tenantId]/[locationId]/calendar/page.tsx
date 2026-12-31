import { getLocationAdmin } from "@/lib/admin";
import { CalendarPanel } from "../../calendar/calendar-panel";

// See ../../../page.tsx.
export const instant = false;

export default async function LocationCalendarPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/[tenantId]/[locationId]/calendar">) {
  const { tenantId, locationId } = await params;
  const { api, location } = await getLocationAdmin(tenantId, locationId);
  return (
    <CalendarPanel
      api={api}
      tenantId={tenantId}
      locations={[location]}
      query={await searchParams}
      location={location}
    />
  );
}
