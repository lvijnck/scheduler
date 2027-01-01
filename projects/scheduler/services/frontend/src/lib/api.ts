import "server-only";
import {
  ActivitiesApi,
  BookingsApi,
  Configuration,
  LocationsApi,
  PaymentsApi,
  TenantsApi,
  type InitOverrideFunction,
} from "@/api/generated";

export const API_URL = process.env.API_URL ?? "http://localhost:8000";

/** For guests. Admin pages use the signed-in user's clients, see admin.ts. */
const configuration = new Configuration({ basePath: API_URL });

export const activitiesApi = new ActivitiesApi(configuration);
export const bookingsApi = new BookingsApi(configuration);
export const locationsApi = new LocationsApi(configuration);
export const paymentsApi = new PaymentsApi(configuration);
export const tenantsApi = new TenantsApi(configuration);

/** Passes on who is asking, because the API limits requests per visitor. */
export const asVisitor =
  (headers: Headers): InitOverrideFunction =>
  async ({ init }) => {
    // The last address is the one our own proxy saw.
    const visitor = headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
    return {
      headers: {
        ...init.headers,
        ...(visitor && { "X-Forwarded-For": visitor }),
      },
    };
  };
