import { getLocationAdmin } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";

// See ../../page.tsx.
export const instant = false;

export default async function DashboardPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/[locationId]">) {
  const { tenantId, locationId } = await params;
  await getLocationAdmin(tenantId, locationId);
  const { admin: t } = await getDictionary();
  return (
    <div className="flex-1 rounded-xl bg-muted/50 p-10">
      <h1>{t.dashboard}</h1>
    </div>
  );
}
