import { Building2, ChevronDown } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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

/** The company you are looking at, and a menu when you have more of them. */
export function CompanyMenu({ t, language, company, companies }: Props) {
  const name = (
    <>
      <Building2 aria-hidden />
      <span className="truncate">{company.name}</span>
    </>
  );
  if (companies.length === 1)
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium [&>svg]:size-4">
        {name}
      </span>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="lg"
          className="min-w-0 shrink"
          aria-label={`${t.chooseCompany}: ${company.name}`}
        >
          {name}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto max-w-72">
        {companies.map(({ id, name }) => (
          <DropdownMenuItem key={id} asChild>
            <Link
              href={`/${language}/admin/${id}`}
              aria-current={id === company.id ? "true" : undefined}
              className="aria-[current]:font-semibold"
            >
              {name}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
