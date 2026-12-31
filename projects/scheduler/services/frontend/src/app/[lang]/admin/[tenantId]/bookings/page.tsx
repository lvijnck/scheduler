import { getCompanyAdmin } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { BookingsTable } from "./bookings-table";
import { bookings } from "./placeholder";

// See ../../page.tsx.
export const instant = false;

export default async function BookingsPage({
  params,
}: PageProps<"/[lang]/admin/[tenantId]/bookings">) {
  await getCompanyAdmin((await params).tenantId);
  const { admin: t, locale } = await getDictionary();
  return (
    <div className="min-w-0 flex-1 rounded-xl bg-muted/50 p-4 md:p-10">
      <h1>{t.bookings}</h1>
      <BookingsTable
        t={t}
        bookings={bookings.map((booking) => ({
          ...booking,
          start: new Date(booking.start).toLocaleString(locale, {
            dateStyle: "medium",
            timeStyle: "short",
          }),
          price: booking.price.toLocaleString(locale, {
            style: "currency",
            currency: "EUR",
          }),
        }))}
      />
    </div>
  );
}
