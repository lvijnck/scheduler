import { getLocationAdmin } from "@/lib/admin";
import { Dashboard } from "../dashboard";

// See ../../page.tsx.
export const instant = false;

export default async function LocationDashboardPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/[locationId]">) {
  const { tenantId, locationId } = await params;
  const { api, location } = await getLocationAdmin(tenantId, locationId);
  return (
    <Dashboard
      api={api}
      tenantId={tenantId}
      locations={[location]}
      location={location}
    />
  );
}
