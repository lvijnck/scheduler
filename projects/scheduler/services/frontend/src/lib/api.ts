import "server-only";
import {
  ActivitiesApi,
  BookingsApi,
  Configuration,
  LocationsApi,
  TenantsApi,
} from "@/api/generated";

export const API_URL = process.env.API_URL ?? "http://localhost:8000";

/** For guests. Admin pages use the signed-in user's clients, see admin.ts. */
const configuration = new Configuration({ basePath: API_URL });

export const activitiesApi = new ActivitiesApi(configuration);
export const bookingsApi = new BookingsApi(configuration);
export const locationsApi = new LocationsApi(configuration);
export const tenantsApi = new TenantsApi(configuration);
