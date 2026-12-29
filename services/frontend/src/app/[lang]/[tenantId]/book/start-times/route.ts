import type { NextRequest } from "next/server";
import { locationsApi } from "@/lib/api";

/** When the activity can start on a day, such as "2027-01-04T10:00:00+01:00". */
export async function GET(
  { nextUrl: { searchParams } }: NextRequest,
  { params }: RouteContext<"/[lang]/[tenantId]/book/start-times">,
) {
  const { raw } = await locationsApi.getLocationStartTimesRaw({
    tenantId: (await params).tenantId,
    locationId: searchParams.get("location") ?? "",
    activityId: searchParams.get("activity") ?? "",
    day: new Date(searchParams.get("day") ?? ""),
  });
  return Response.json(await raw.json());
}
