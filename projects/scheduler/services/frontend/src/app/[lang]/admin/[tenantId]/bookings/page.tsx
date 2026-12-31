import { getCompanyAdmin, getLocations } from "@/lib/admin";
import { BookingsPanel } from "./bookings-panel";

// See ../../page.tsx.
export const instant = false;

export default async function CompanyBookingsPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/bookings">) {
  const { tenantId } = await params;
  const { api } = await getCompanyAdmin(tenantId);
  return (
    <BookingsPanel
      api={api}
      tenantId={tenantId}
      locations={await getLocations(tenantId)}
    />
  );
}
