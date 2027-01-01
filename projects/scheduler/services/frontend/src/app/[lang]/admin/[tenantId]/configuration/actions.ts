"use server";

import { refresh } from "next/cache";
import {
  ActivitiesApi,
  ActivityResourcesApi,
  ClosingSlotsApi,
  OpeningSlotsApi,
  ResourcesApi,
  ResponseError,
  TenantsApi,
} from "@/api/generated";
import { getCompanyAdmin, getLocationAdmin } from "@/lib/admin";
import type { Dictionary } from "@/lib/dictionary";
import { readActivity, readResource } from "./forms";
import { readClosingSlot, readOpeningSlot } from "./opening-hours";

/** Undefined when it worked. */
export type Problem = keyof Dictionary["admin"]["problems"] | undefined;

/** Creates an activity without an id. `linked` are the resources that the form showed as chosen. */
export async function saveActivity(
  tenantId: string,
  activityId: string | null,
  linked: string[],
  form: FormData,
): Promise<Problem> {
  const { api } = await getCompanyAdmin(tenantId);
  const activities = new ActivitiesApi(api);
  const links = new ActivityResourcesApi(api);
  const chosen = form.getAll("resource").map(String);
  return attempt(async () => {
    const fields = readActivity(form);
    const { id } = activityId
      ? await activities.updateActivity({
          tenantId,
          activityId,
          activityUpdate: fields,
        })
      : await activities.createActivity({ tenantId, activityCreate: fields });

    const removed = linked.filter((resource) => !chosen.includes(resource));
    const { items } = removed.length
      ? await links.listActivityResources({
          tenantId,
          activityId: id,
          size: 100,
        })
      : { items: [] };
    const results = await Promise.allSettled([
      ...chosen
        .filter((resource) => !linked.includes(resource))
        .map((resourceId) =>
          links.createActivityResource({
            tenantId,
            activityResourceCreate: { activityId: id, resourceId },
          }),
        ),
      ...items
        .filter(({ resourceId }) => removed.includes(resourceId))
        .map((link) =>
          links.deleteActivityResource({
            tenantId,
            activityResourceId: link.id,
          }),
        ),
    ]);
    if (results.every(({ status }) => status === "fulfilled")) return;
    if (activityId) return "notLinked";
    // Otherwise trying again would say that the name is taken.
    await activities.deleteActivity({ tenantId, activityId: id });
    return "unknown";
  });
}

export async function deleteActivity(
  tenantId: string,
  activityId: string,
): Promise<Problem> {
  const { api } = await getCompanyAdmin(tenantId);
  return attempt(() =>
    new ActivitiesApi(api).deleteActivity({ tenantId, activityId }),
  );
}

/** Creates a resource without an id, at the location from the form. */
export async function saveResource(
  tenantId: string,
  existing: { id: string; locationId: string } | null,
  form: FormData,
): Promise<Problem> {
  const { api } = await getCompanyAdmin(tenantId);
  const resources = new ResourcesApi(api);
  const fields = readResource(form);
  // The API does not compare them.
  if (fields.minCapacity > fields.maxCapacity) return "capacity";
  return attempt(async () => {
    if (existing)
      await resources.updateResource({
        tenantId,
        locationId: existing.locationId,
        resourceId: existing.id,
        resourceUpdate: fields,
      });
    else
      await resources.createResource({
        tenantId,
        locationId: String(form.get("location")),
        resourceCreate: fields,
      });
  });
}

export async function deleteResource(
  tenantId: string,
  locationId: string,
  resourceId: string,
): Promise<Problem> {
  const { api } = await getCompanyAdmin(tenantId);
  return attempt(() =>
    new ResourcesApi(api).deleteResource({ tenantId, locationId, resourceId }),
  );
}

/** Creates opening hours without an id, at the location from the form. */
export async function saveOpeningHours(
  tenantId: string,
  existing: { id: string; locationId: string } | null,
  form: FormData,
): Promise<Problem> {
  const locationId = existing?.locationId ?? String(form.get("location"));
  const { api, location } = await getLocationAdmin(tenantId, locationId);
  const slots = new OpeningSlotsApi(api);
  return attempt(async () => {
    const fields = readOpeningSlot(
      form,
      location.timezone,
      location.openingSlots.find(({ id }) => id === existing?.id),
    );
    if (existing)
      await slots.updateOpeningSlot({
        tenantId,
        locationId,
        openingSlotId: existing.id,
        openingSlotUpdate: fields,
      });
    else
      await slots.createOpeningSlot({
        tenantId,
        locationId,
        openingSlotCreate: fields,
      });
  });
}

export async function deleteOpeningHours(
  tenantId: string,
  locationId: string,
  openingSlotId: string,
): Promise<Problem> {
  const { api } = await getCompanyAdmin(tenantId);
  return attempt(() =>
    new OpeningSlotsApi(api).deleteOpeningSlot({
      tenantId,
      locationId,
      openingSlotId,
    }),
  );
}

/** Creates a period that a location is closed without an id, at the location from the form. */
export async function saveClosingHours(
  tenantId: string,
  existing: { id: string; locationId: string } | null,
  form: FormData,
): Promise<Problem> {
  const locationId = existing?.locationId ?? String(form.get("location"));
  const { api, location } = await getLocationAdmin(tenantId, locationId);
  const slots = new ClosingSlotsApi(api);
  return attempt(async () => {
    const fields = readClosingSlot(form, location.timezone);
    if (!fields) return "period";
    if (existing)
      await slots.updateClosingSlot({
        tenantId,
        locationId,
        closingSlotId: existing.id,
        closingSlotUpdate: fields,
      });
    else
      await slots.createClosingSlot({
        tenantId,
        locationId,
        closingSlotCreate: fields,
      });
  });
}

export async function deleteClosingHours(
  tenantId: string,
  locationId: string,
  closingSlotId: string,
): Promise<Problem> {
  const { api } = await getCompanyAdmin(tenantId);
  return attempt(() =>
    new ClosingSlotsApi(api).deleteClosingSlot({
      tenantId,
      locationId,
      closingSlotId,
    }),
  );
}

/** The API only lets owners do this. */
export async function saveBookingPage(
  tenantId: string,
  form: FormData,
): Promise<Problem> {
  const { api } = await getCompanyAdmin(tenantId);
  return attempt(async () => {
    await new TenantsApi(api).updateTenant({
      tenantId,
      tenantUpdate: { maxDaysAhead: Number(form.get("maxDaysAhead")) },
    });
  });
}

/** Also loads the page again when it failed, because a part may be saved. */
async function attempt(change: () => Promise<Problem | void>) {
  try {
    return (await change()) ?? undefined;
  } catch (error) {
    if (error instanceof ResponseError) {
      const { status } = error.response;
      if (status === 403) return "notAllowed";
      if (status === 409) return "nameTaken";
      if (status === 422) return "details";
    }
    console.error(error);
    return "unknown";
  } finally {
    refresh();
  }
}
