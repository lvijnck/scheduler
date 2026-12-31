"use client";

import { CalendarDays, LayoutDashboard } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import {
  BreadcrumbItem,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Dictionary } from "@/lib/dictionary";

type Props = { t: Dictionary["admin"]; company: string };

/** The pages of the location you are looking at. */
function usePages({ t, company }: Props) {
  const { locationId } = useParams<{ locationId?: string }>();
  if (!locationId) return [];
  const home = `${company}/${locationId}`;
  return [
    { name: t.dashboard, icon: LayoutDashboard, href: home },
    { name: t.bookings, icon: CalendarDays, href: `${home}/bookings` },
  ];
}

export function Nav(props: Props) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const pages = usePages(props);
  return (
    <nav aria-label={props.t.menu}>
      <SidebarMenu>
        {pages.map(({ name, icon: Icon, href }) => (
          <SidebarMenuItem key={href}>
            <SidebarMenuButton
              asChild
              isActive={pathname === href}
              tooltip={name}
            >
              <Link
                href={href as Route}
                aria-current={pathname === href ? "page" : undefined}
                onClick={() => setOpenMobile(false)}
              >
                <Icon aria-hidden />
                <span>{name}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </nav>
  );
}

/** The name of the open page, in the header. */
export function PageName(props: Props) {
  const pathname = usePathname();
  const page = usePages(props).find(({ href }) => href === pathname);
  if (!page) return null;
  return (
    <>
      <BreadcrumbSeparator />
      <BreadcrumbItem>
        <BreadcrumbPage>{page.name}</BreadcrumbPage>
      </BreadcrumbItem>
    </>
  );
}
