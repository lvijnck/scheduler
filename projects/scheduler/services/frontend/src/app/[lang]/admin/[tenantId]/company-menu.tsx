"use client";

import { Building2, ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { Dictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";

type Company = { id: string; name: string };
type Props = {
  t: Dictionary["admin"];
  language: Language;
  company: Company;
  companies: Company[];
  email: string;
};

/** The company you are looking at, and a menu to open another one. */
export function CompanyMenu({ t, language, company, companies, email }: Props) {
  const { isMobile } = useSidebar();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label={`${t.chooseCompany}: ${company.name}`}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <Building2 aria-hidden />
              </span>
              <span className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{company.name}</span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {email}
                </span>
              </span>
              <ChevronsUpDown aria-hidden className="ml-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "bottom" : "right"}
            align="start"
            className="w-fit max-w-72"
          >
            <DropdownMenuLabel>{t.companies}</DropdownMenuLabel>
            {companies.map(({ id, name }) => (
              <DropdownMenuItem key={id} asChild className="gap-2 p-2">
                <Link
                  href={`/${language}/admin/${id}`}
                  aria-current={id === company.id ? "true" : undefined}
                  className="aria-[current]:font-medium"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md border">
                    <Building2 aria-hidden className="size-3.5" />
                  </span>
                  <span className="truncate">{name}</span>
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
