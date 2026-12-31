import { getLocationAdmin, getLocations } from "@/lib/admin";
import { ConfigurationPanel } from "../../configuration/configuration-panel";

// See ../../../page.tsx.
export const instant = false;

export default async function LocationConfigurationPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/[locationId]/configuration">) {
  const { tenantId, locationId } = await params;
  const { api, location } = await getLocationAdmin(tenantId, locationId);
  return (
    <ConfigurationPanel
      api={api}
      tenantId={tenantId}
      locations={await getLocations(tenantId)}
      location={location}
    />
  );
}
