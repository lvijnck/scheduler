import { lang } from "next/root-params";
import type { ReactNode } from "react";
import { getCompanyAdmin, getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { LocationNav, ViewNav } from "./nav";

type Props = {
  tenantId: string;
  location?: { name: string };
  title: string;
  /** Shows the switch between the list and the calendar. */
  withViews?: boolean;
  /** More to choose, before that switch. */
  children?: ReactNode;
};

/** The title of a page, what it is about, and the locations to switch to. */
export async function PageHeader({
  tenantId,
  location,
  title,
  withViews,
  children,
}: Props) {
  const { company } = await getCompanyAdmin(tenantId);
  const locations = await getLocations(tenantId);
  const { admin: t } = await getDictionary();
  const url = `/${await lang()}/admin/${tenantId}`;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-6">
      <div className="max-md:pr-14">
        <p className="text-muted-foreground">
          {company.name} · {location?.name ?? t.allLocations}
        </p>
        <h1 className="mt-1 text-2xl font-medium tracking-[-0.03em] md:text-3xl">
          {title}
        </h1>
      </div>
      <div className="flex max-w-full flex-wrap gap-3 md:justify-end">
        {children}
        {withViews && <ViewNav t={t} company={url} />}
        <LocationNav
          t={t}
          company={url}
          locations={locations.map(({ id, name }) => ({ id, name }))}
        />
      </div>
    </div>
  );
}
