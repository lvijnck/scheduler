import { lang } from "next/root-params";
import { getCompanyAdmin } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";
import { CompanyMenu } from "./company-menu";
import { PageNav } from "./nav";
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
    <div className="mx-auto max-w-400 p-3 md:px-8">
      <header className="relative grid items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
        <div className="flex min-w-0 md:col-start-2">
          <PageNav t={t} company={`/${language}/admin/${tenantId}`}>
            <CompanyMenu
              t={t}
              language={language}
              company={company}
              companies={companies}
            />
          </PageNav>
        </div>
        {/* On a phone the menu needs the whole width, so this is next to the title. */}
        <div className="justify-self-end max-md:absolute max-md:top-full max-md:right-0 max-md:mt-5">
          <UserMenu t={t} language={language} email={email} />
        </div>
      </header>
      <main className="mt-5 pb-5 lg:mt-8">{children}</main>
    </div>
  );
}
