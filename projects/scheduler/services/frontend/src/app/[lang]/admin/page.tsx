import { redirect } from "next/navigation";
import { lang } from "next/root-params";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { getAdmin } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";
import { logOut } from "./actions";

// Who is signed in decides what to show, so wait for that.
export const instant = false;

/** Opens the user's first company. */
export default async function AdminPage() {
  const { companies, email } = await getAdmin();
  const language = (await lang()) as Language;
  if (companies.length > 0) redirect(`/${language}/admin/${companies[0].id}`);

  const { admin: t } = await getDictionary();
  return (
    <main className="grid min-h-svh place-items-center bg-panel p-4">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{t.noAccess}</EmptyTitle>
          <EmptyDescription>
            {t.noAccessText.replace("{email}", email)}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <form action={logOut.bind(null, language)}>
            <Button type="submit" size="lg">
              {t.signOut}
            </Button>
          </form>
        </EmptyContent>
      </Empty>
    </main>
  );
}
