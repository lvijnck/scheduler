import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { getCompanyAdmin, getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { Dashboard } from "./dashboard";
import { PageHeader } from "./page-header";

// See ../page.tsx.
export const instant = false;

export default async function CompanyDashboardPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]">) {
  const { tenantId } = await params;
  const { api } = await getCompanyAdmin(tenantId);
  const locations = await getLocations(tenantId);
  if (locations.length > 0)
    return <Dashboard api={api} tenantId={tenantId} locations={locations} />;

  const { admin: t } = await getDictionary();
  return (
    <>
      <PageHeader tenantId={tenantId} title={t.dashboard} />
      <Card className="rounded-lg ring-0">
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t.noLocations}</EmptyTitle>
            <EmptyDescription>{t.noLocationsText}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    </>
  );
}
