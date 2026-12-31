"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Dictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";

type Company = { id: string; name: string };
type Props = {
  t: Dictionary["admin"];
  language: Language;
  company: Company;
  companies: Company[];
};

/** The company you are looking at, and a menu to open another one. */
export function CompanyMenu({ t, language, company, companies }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-auto rounded-md px-2.5 py-2 text-[13px] leading-normal md:px-4 md:text-sm"
          aria-label={`${t.chooseCompany}: ${company.name}`}
        >
          <span className="max-w-40 truncate">{company.name}</span>
          <ChevronDown aria-hidden className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-fit max-w-72">
        <DropdownMenuLabel>{t.companies}</DropdownMenuLabel>
        {companies.map(({ id, name }) => (
          <DropdownMenuItem key={id} asChild className="p-2">
            <Link
              href={`/${language}/admin/${id}`}
              aria-current={id === company.id ? "true" : undefined}
              className="aria-[current]:font-medium"
            >
              <span className="truncate">{name}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
