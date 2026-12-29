import { getDictionary } from "@/lib/dictionary";

export default async function HomePage() {
  const t = await getDictionary();
  return (
    <main className="mx-auto max-w-prose p-8">
      <h1 className="text-2xl font-medium">Scheduler</h1>
      <p className="mt-2">{t.home}</p>
    </main>
  );
}
