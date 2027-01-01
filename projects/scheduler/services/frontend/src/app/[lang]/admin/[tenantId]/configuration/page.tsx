import { getCompanyAdmin, getLocations } from "@/lib/admin";
import { ConfigurationPanel } from "./configuration-panel";

// See ../../page.tsx.
export const instant = false;

export default async function CompanyConfigurationPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/configuration">) {
  const { tenantId } = await params;
  const { api } = await getCompanyAdmin(tenantId);
  return (
    <ConfigurationPanel
      api={api}
      tenantId={tenantId}
      locations={await getLocations(tenantId)}
    />
  );
}
