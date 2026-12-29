import { getDictionary } from "@/lib/dictionary";

export default async function NotFound() {
  const t = await getDictionary();
  return (
    <main className="grid min-h-svh place-items-center p-8">
      <p>{t.notFound}</p>
    </main>
  );
}
