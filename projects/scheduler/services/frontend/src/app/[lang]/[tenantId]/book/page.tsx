import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ResponseError } from "@/api/generated";
import { activitiesApi, locationsApi, tenantsApi } from "@/lib/api";
import { COLORS } from "@/lib/colors";
import { getDictionary } from "@/lib/dictionary";
import { BookingForm } from "./booking-form";

type Props = PageProps<"/[lang]/[tenantId]/book">;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).title };
}

export default function BookPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-svh" aria-busy="true" />}>
      <Booking params={params} />
    </Suspense>
  );
}

async function Booking({ params }: Pick<Props, "params">) {
  const { tenantId } = await params;
  const t = await getDictionary();
  const saved = (await cookies()).get("color")?.value;
  const { tenant, locations, activities, now } = await load(tenantId);
  if (locations.length === 0)
    return (
      <main className="grid min-h-svh place-items-center p-8">
        <p>{t.nothingToBook}</p>
      </main>
    );
  return (
    <BookingForm
      t={t}
      tenantId={tenantId}
      business={tenant.name}
      maxDaysAhead={tenant.maxDaysAhead}
      locations={locations}
      activities={activities}
      now={now}
      savedColor={COLORS.find((color) => color === saved) ?? tenant.theme}
    />
  );
}

/** What guests can choose from, with only the fields that the form needs. */
async function load(tenantId: string) {
  // shortcut: the first 100 of each. Load more pages when a tenant gets that big.
  const [tenant, locationPage, activityPage] = await Promise.all([
    tenantsApi.getTenant({ tenantId }),
    locationsApi.listLocations({ tenantId, size: 100 }),
    activitiesApi.listActivities({ tenantId, size: 100 }),
  ]).catch((error) => {
    // 422: not a valid id
    if (
      error instanceof ResponseError &&
      [404, 422].includes(error.response.status)
    )
      notFound();
    throw error;
  });

  // Only what can be booked: with a price, and if that is not zero, with a way to pay it.
  const bookable = activityPage.items.filter(({ basePrice, pricePerPerson }) =>
    basePrice || pricePerPerson
      ? tenant.canReceivePayments
      : (basePrice ?? pricePerPerson) != null,
  );
  const activities = bookable.map((activity) => ({
    id: activity.id,
    name: activity.name,
    durationMinutes: activity.durationMinutes,
    basePrice: activity.basePrice ?? 0,
    pricePerPerson: activity.pricePerPerson ?? 0,
    groups: activity.resources.map((resource) => ({
      locationId: resource.locationId,
      min: resource.minCapacity,
      max: resource.maxCapacity,
    })),
  }));
  const locations = locationPage.items
    .filter(({ id }) =>
      activities.some((a) => a.groups.some((g) => g.locationId === id)),
    )
    .map((location) => ({
      id: location.id,
      name: location.name,
      timezone: location.timezone.name,
    }));
  return { tenant, locations, activities, now: Date.now() };
}
