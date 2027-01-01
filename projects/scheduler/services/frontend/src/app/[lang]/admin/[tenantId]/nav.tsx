"use client";

import { CalendarDays, CreditCard, LayoutDashboard } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BreadcrumbPage } from "@/components/ui/breadcrumb";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Dictionary } from "@/lib/dictionary";

type Props = { t: Dictionary["admin"]; home: string };

const pages = ({ t, home }: Props) => [
  { name: t.dashboard, icon: LayoutDashboard, href: home },
  { name: t.bookings, icon: CalendarDays, href: `${home}/bookings` },
  { name: t.payments, icon: CreditCard, href: `${home}/payments` },
];

export function Nav(props: Props) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  return (
    <nav aria-label={props.t.menu}>
      <SidebarMenu>
        {pages(props).map(({ name, icon: Icon, href }) => (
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
  return (
    <BreadcrumbPage>
      {pages(props).find(({ href }) => href === pathname)?.name}
    </BreadcrumbPage>
  );
}
