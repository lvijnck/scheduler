"use server";

import { BookingsApi } from "@/api/generated";
import { getLocationAdmin } from "@/lib/admin";
import { attempt } from "../attempt";
import type { Problem } from "../save-form";

export async function deleteBooking(
  tenantId: string,
  locationId: string,
  bookingId: string,
): Promise<Problem> {
  const { api } = await getLocationAdmin(tenantId, locationId);
  return attempt(() =>
    new BookingsApi(api).deleteBooking({ tenantId, locationId, bookingId }),
  );
}
