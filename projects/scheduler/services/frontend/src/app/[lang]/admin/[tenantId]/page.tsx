import type { Route } from "next";
import { redirect } from "next/navigation";
import { lang } from "next/root-params";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { getCompanyAdmin, getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";

// See ../page.tsx.
export const instant = false;

/** Opens the company's first location. */
export default async function CompanyPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]">) {
  const { tenantId } = await params;
  await getCompanyAdmin(tenantId);
  const [first] = await getLocations(tenantId);
  if (first)
    redirect(`/${await lang()}/admin/${tenantId}/${first.id}` as Route);

  const { admin: t } = await getDictionary();
  return (
    <Empty className="bg-muted/50">
      <EmptyHeader>
        <EmptyTitle>{t.noLocations}</EmptyTitle>
        <EmptyDescription>{t.noLocationsText}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
