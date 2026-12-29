import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ResponseError, type ActivityRead } from "@/api/generated";
import { activitiesApi, locationsApi, tenantsApi } from "@/lib/api";
import { COLORS } from "@/lib/colors";
import { getDictionary } from "@/lib/dictionary";
import { BookingForm } from "./booking-form";
import type { Slot } from "./start-times";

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

  const activities = activityPage.items.map((activity) => ({
    id: activity.id,
    name: activity.name,
    durationMinutes: activity.durationMinutes,
    items: items(activity),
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
      openingSlots: location.openingSlots.map(slot),
      closingSlots: location.closingSlots.map(slot),
    }));
  return { tenant, locations, activities, now: Date.now() };
}

/** In order. An activity without items is one item itself. */
function items({ name, durationMinutes, items }: ActivityRead) {
  const during = items
    .filter(({ startMinute }) => startMinute < durationMinutes)
    .map(({ name, startMinute }) => ({ name, startMinute }))
    .sort((a, b) => a.startMinute - b.startMinute);
  return during.length ? during : [{ name, startMinute: 0 }];
}

const slot = ({ startsAt, endsAt, frequency }: Slot): Slot => ({
  startsAt,
  endsAt,
  frequency,
});
