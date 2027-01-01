import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { lang } from "next/root-params";
import { cache } from "react";
import {
  Configuration,
  LocationsApi,
  ResponseError,
  TenantsApi,
  UsersApi,
} from "@/api/generated";
import { accessToken } from "@/auth";
import { API_URL } from "./api";
import type { Language } from "./languages";

/** The signed-in user and the companies they may manage. Asks the API once per request. */
export const getAdmin = cache(async () => {
  const token = await accessToken((await cookies()).toString());
  if (!token) return toLogin();
  const api = new Configuration({ basePath: API_URL, accessToken: token });
  try {
    const [user, companies] = await Promise.all([
      new UsersApi(api).me(),
      // shortcut: the first 100. Platform admins see every company, so add a search when there are more.
      new TenantsApi(api).listTenants({ size: 100 }),
    ]);
    return {
      api,
      email: user.email ?? "",
      companies: companies.items.map(({ id, name, maxDaysAhead }) => ({
        id,
        name,
        maxDaysAhead,
      })),
    };
  } catch (error) {
    if (error instanceof ResponseError && error.response.status === 401)
      return toLogin();
    throw error;
  }
});

/** Like getAdmin, for the pages of one company. Every one of them must call this. */
export async function getCompanyAdmin(tenantId: string) {
  const admin = await getAdmin();
  const company = admin.companies.find(({ id }) => id === tenantId);
  if (!company) notFound();
  return { ...admin, company };
}

/** The locations of a company that the user may manage. Asks the API once per request. */
export const getLocations = cache(async (tenantId: string) => {
  const { api } = await getCompanyAdmin(tenantId);
  // shortcut: the first 100. Load more pages when a company gets that big.
  const { items } = await new LocationsApi(api).listLocations({
    tenantId,
    size: 100,
  });
  // By age, so that a new location does not change the colours of the others.
  const oldest = items
    .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map(({ id }) => id);
  return items.map(({ id, name, timezone, openingSlots, closingSlots }) => ({
    id,
    name,
    // shortcut: six colours, then they repeat. Let companies choose them when one has more locations.
    color: `var(--location-${(oldest.indexOf(id) % 6) + 1})`,
    timezone: timezone.name,
    openingSlots,
    closingSlots,
  }));
});

/** Like getCompanyAdmin, for the pages of one location. Every one of them must call this. */
export async function getLocationAdmin(tenantId: string, locationId: string) {
  const admin = await getCompanyAdmin(tenantId);
  const location = (await getLocations(tenantId)).find(
    ({ id }) => id === locationId,
  );
  if (!location) notFound();
  return { ...admin, location };
}

async function toLogin(): Promise<never> {
  redirect(`/${(await lang()) as Language}/admin/login`);
}
