import { Search } from "lucide-react";
import { lang } from "next/root-params";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
} from "@/components/ui/breadcrumb";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getCompanyAdmin, getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";
import { CompanyMenu } from "./company-menu";
import { LocationMenu } from "./location-menu";
import { Nav, PageName } from "./nav";
import { UserMenu } from "./user-menu";

// See ../page.tsx.
export const instant = false;

export default async function CompanyLayout({
  children,
  params,
}: LayoutProps<"/[lang]/admin/[tenantId]">) {
  const { tenantId } = await params;
  const { company, companies, email } = await getCompanyAdmin(tenantId);
  const locations = (await getLocations(tenantId)).map(({ id, name }) => ({
    id,
    name,
  }));
  const { admin: t } = await getDictionary();
  const language = (await lang()) as Language;
  const companyPath = `/${language}/admin/${tenantId}`;
  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar
          collapsible="icon"
          className="group-data-[side=left]:border-r-0"
        >
          <SidebarHeader>
            <CompanyMenu
              t={t}
              language={language}
              company={company}
              companies={companies}
              email={email}
            />
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupLabel>{t.menu}</SidebarGroupLabel>
              <Nav t={t} company={companyPath} />
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <SidebarInset className="min-w-0">
          <header className="flex h-16 shrink-0 items-center gap-2 px-4">
            <SidebarTrigger className="-ml-1" aria-label={t.toggleMenu} />
            <Separator
              orientation="vertical"
              className="mr-2 data-vertical:h-4 data-vertical:self-auto"
            />
            <Breadcrumb className="min-w-0 flex-1">
              <BreadcrumbList className="flex-nowrap">
                <BreadcrumbItem className="min-w-0 max-md:hidden">
                  <span className="truncate">{company.name}</span>
                </BreadcrumbItem>
                <LocationMenu t={t} locations={locations} />
                <PageName t={t} company={companyPath} />
              </BreadcrumbList>
            </Breadcrumb>
            {/* shortcut: only the look, it finds nothing yet. Connect it when there is something to search. */}
            <div
              role="search"
              className="relative w-full max-w-xs max-md:hidden"
            >
              <Search
                aria-hidden
                className="absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label={t.search}
                placeholder={`${t.search}...`}
                className="h-10 border-none bg-muted/50 pl-8"
              />
            </div>
            <div className="flex justify-end md:flex-1">
              <UserMenu t={t} language={language} email={email} />
            </div>
          </header>
          <div className="flex flex-1 flex-col gap-4 p-4 pt-0">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
