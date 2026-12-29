import type { NextRequest } from "next/server";
import { locationsApi } from "@/lib/api";

/** The days of a month that can be booked, such as "2027-01-04". */
export async function GET(
  { nextUrl: { searchParams } }: NextRequest,
  { params }: RouteContext<"/[lang]/[tenantId]/book/available-days">,
) {
  const { raw } = await locationsApi.getLocationAvailableDaysRaw({
    tenantId: (await params).tenantId,
    locationId: searchParams.get("location") ?? "",
    activityId: searchParams.get("activity") ?? "",
    month: searchParams.get("month") ?? "",
  });
  return Response.json(await raw.json());
}
