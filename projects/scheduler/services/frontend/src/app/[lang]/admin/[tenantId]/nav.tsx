"use client";

import {
  CalendarDays,
  LayoutGrid,
  List,
  type LucideIcon,
  Settings2,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/dictionary";
import { cn } from "@/lib/utils";

type Props = { t: Dictionary["admin"]; company: string };

/** The open location, or else the whole company, and which of its pages is open. */
function useOpen(company: string) {
  const { locationId } = useParams<{ locationId?: string }>();
  const scope = locationId ? `${company}/${locationId}` : company;
  return { scope, page: usePathname().slice(scope.length) };
}

export function Pills({
  label,
  links,
  quiet,
  children,
}: {
  label: string;
  /** Without colour, for what matters less than the menu. */
  quiet?: boolean;
  children?: ReactNode;
  links: { name: string; href: string; open: boolean; icon?: LucideIcon }[];
}) {
  return (
    <nav
      aria-label={label}
      className="flex max-w-full overflow-x-auto rounded-lg bg-raised p-1"
    >
      {children}
      {links.map(({ name, href, open, icon: Icon }) => (
        <Link
          key={name + href}
          href={href as Route}
          aria-current={open ? "page" : undefined}
          className={cn(
            "flex items-center gap-2 rounded-md px-2 py-2 text-[13px] font-medium md:px-5 md:text-sm whitespace-nowrap outline-none not-aria-[current]:hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            quiet
              ? "aria-[current]:bg-hover"
              : "aria-[current]:lit aria-[current]:bg-primary aria-[current]:text-primary-foreground",
          )}
        >
          {/* A phone has no room for them. */}
          {Icon && <Icon aria-hidden className="size-4 max-md:hidden" />}
          {name}
        </Link>
      ))}
    </nav>
  );
}

/** The pages, after the menu to choose a company. You stay in the same location. */
export function PageNav({
  t,
  company,
  children,
}: Props & { children: ReactNode }) {
  const { scope, page } = useOpen(company);
  return (
    <Pills
      label={t.menu}
      links={[
        { name: t.dashboard, path: "", icon: LayoutGrid },
        { name: t.bookings, path: "/calendar", icon: CalendarDays },
        { name: t.configuration, path: "/configuration", icon: Settings2 },
      ].map(({ name, path, icon }) => ({
        name,
        icon,
        href: scope + path,
        // The list is another view of the bookings.
        open: (page === "/bookings" ? "/calendar" : page) === path,
      }))}
    >
      {children}
    </Pills>
  );
}

/** The bookings in a calendar or as a list. */
export function ViewNav({ t, company }: Props) {
  const { scope, page } = useOpen(company);
  return (
    <Pills
      quiet
      label={t.view}
      links={[
        { name: t.calendar, path: "/calendar", icon: CalendarDays },
        { name: t.list, path: "/bookings", icon: List },
      ].map(({ name, path, icon }) => ({
        name,
        icon,
        href: scope + path,
        open: page === path,
      }))}
    />
  );
}

/** The locations. You stay on the same page, and in the same week of the calendar. */
export function LocationNav({
  t,
  company,
  locations,
}: Props & { locations: { id: string; name: string }[] }) {
  const { scope, page } = useOpen(company);
  const search = useSearchParams().toString();
  return (
    <Pills
      label={t.locations}
      links={[
        { name: t.allLocations, path: company },
        ...locations.map(({ id, name }) => ({
          name,
          path: `${company}/${id}`,
        })),
      ].map(({ name, path }) => ({
        name,
        href: path + page + (search && `?${search}`),
        open: path === scope,
      }))}
    />
  );
}
