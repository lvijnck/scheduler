import { lang } from "next/root-params";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getDictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";
import { logIn } from "../actions";

type Props = PageProps<"/[lang]/admin/login">;

export default async function LoginPage({ searchParams }: Props) {
  const { admin: t } = await getDictionary();
  const language = (await lang()) as Language;
  return (
    <main className="grid min-h-svh place-items-center bg-accent p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">Scheduler</h1>
          </CardTitle>
          <CardDescription>{t.signInText}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Suspense>
            <Failed searchParams={searchParams} text={t.signInFailed} />
          </Suspense>
          <form action={logIn.bind(null, language)}>
            <Button type="submit" size="lg" className="w-full">
              {t.signIn}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

/** Auth.js sends people back here with an error in the URL. */
async function Failed({
  searchParams,
  text,
}: Pick<Props, "searchParams"> & { text: string }) {
  if ((await searchParams).error === undefined) return null;
  return (
    <p role="alert" className="text-sm">
      {text}
    </p>
  );
}
