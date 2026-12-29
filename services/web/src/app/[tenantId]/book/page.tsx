import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ResponseError } from "@/api/generated";
import { activitiesApi, locationsApi } from "@/lib/api";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = { title: "Book" };

export default function BookPage({ params }: PageProps<"/[tenantId]/book">) {
  return (
    <Suspense fallback={<div className="min-h-svh" aria-busy="true" />}>
      <Booking params={params} />
    </Suspense>
  );
}

async function Booking({
  params,
}: Pick<PageProps<"/[tenantId]/book">, "params">) {
  const { tenantId } = await params;
  const { locations, activities, now } = await load(tenantId);
  if (locations.length === 0)
    return (
      <main className="grid min-h-svh place-items-center p-8">
        <p>Nothing can be booked here yet.</p>
      </main>
    );
  return (
    <BookingForm
      tenantId={tenantId}
      locations={locations}
      activities={activities}
      now={now}
    />
  );
}

/** What guests can choose from, with only the fields that the form needs. */
async function load(tenantId: string) {
  // shortcut: the first 100 of each. Load more pages when a tenant gets that big.
  const [locationPage, activityPage] = await Promise.all([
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
      openingSlots: location.openingSlots.map(
        ({ opensDay, opensAt, closesDay, closesAt }) => ({
          opensDay,
          opensAt,
          closesDay,
          closesAt,
        }),
      ),
      closingSlots: location.closingSlots.map(({ startsAt, endsAt }) => ({
        startsAt,
        endsAt,
      })),
    }));
  return { locations, activities, now: Date.now() };
}
