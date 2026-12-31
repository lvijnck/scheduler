import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary } from "@/lib/dictionary";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: (await getDictionary()).admin.title,
    robots: { index: false },
  };
}

/** The look of all admin pages. Each page checks who is signed in. */
export default function AdminLayout({
  children,
}: LayoutProps<"/[lang]/admin">) {
  return (
    <div data-color="admin" className="min-h-svh">
      <Suspense
        fallback={
          <div aria-busy="true" className="grid gap-4 p-6">
            <Skeleton className="h-10" />
            <Skeleton className="h-40" />
          </div>
        }
      >
        {children}
      </Suspense>
    </div>
  );
}
