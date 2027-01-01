import type { Route } from "next";
import { redirect } from "next/navigation";
import { lang } from "next/root-params";
import { getCompanyAdmin, getLocations } from "@/lib/admin";
import { CalendarPanel } from "./calendar-panel";

// See ../../page.tsx.
export const instant = false;

/** The bookings of all locations of the company. */
export default async function CompanyCalendarPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/[tenantId]/calendar">) {
  const { tenantId } = await params;
  const { api } = await getCompanyAdmin(tenantId);
  const locations = await getLocations(tenantId);
  // The dashboard tells that there are no locations yet.
  if (locations.length === 0)
    redirect(`/${await lang()}/admin/${tenantId}` as Route);
  return (
    <CalendarPanel
      api={api}
      tenantId={tenantId}
      locations={locations}
      query={await searchParams}
    />
  );
}
