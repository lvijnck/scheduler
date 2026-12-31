import { ChartNoAxesColumn } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { getCompanyAdmin } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";

// See ../page.tsx.
export const instant = false;

export default async function DashboardPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]">) {
  await getCompanyAdmin((await params).tenantId);
  const { admin: t } = await getDictionary();
  return (
    <main>
      <div className="border-b bg-panel">
        <h1 className="px-4 py-6 text-2xl font-semibold sm:px-8">
          {t.dashboard}
        </h1>
        <dl className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[t.bookings, t.revenue, t.guests].map((figure) => (
            <div key={figure} className="grid gap-2 px-4 py-5 sm:px-8">
              <dt className="text-sm">{figure}</dt>
              <dd className="grid gap-1">
                <span aria-hidden className="text-2xl font-semibold">
                  –
                </span>
                <span className="text-sm text-muted-foreground">
                  {t.noData}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <Empty className="py-20">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ChartNoAxesColumn aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{t.empty}</EmptyTitle>
          <EmptyDescription>{t.emptyText}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </main>
  );
}
