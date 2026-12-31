import { LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { lang } from "next/root-params";
import { Button } from "@/components/ui/button";
import { getCompanyAdmin } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";
import { CompanyMenu } from "./company-menu";
import { UserMenu } from "./user-menu";

// See ../page.tsx.
export const instant = false;

export default async function CompanyLayout({
  children,
  params,
}: LayoutProps<"/[lang]/admin/[tenantId]">) {
  const { tenantId } = await params;
  const { company, companies, email } = await getCompanyAdmin(tenantId);
  const { admin: t } = await getDictionary();
  const language = (await lang()) as Language;
  return (
    <>
      <header className="bg-panel">
        <div className="flex h-16 items-center gap-2 border-b px-4 sm:gap-4 sm:px-8">
          <span className="font-semibold max-sm:hidden">Scheduler</span>
          <CompanyMenu
            t={t}
            language={language}
            company={company}
            companies={companies}
          />
          <div className="ml-auto">
            <UserMenu t={t} language={language} email={email} />
          </div>
        </div>
        <nav
          aria-label={t.menu}
          className="flex h-14 items-center gap-2 border-b px-4 sm:px-8"
        >
          <Button
            asChild
            variant="ghost"
            size="lg"
            className="bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground"
          >
            <Link href={`/${language}/admin/${tenantId}`} aria-current="page">
              <LayoutDashboard aria-hidden />
              {t.dashboard}
            </Link>
          </Button>
        </nav>
      </header>
      {children}
    </>
  );
}
