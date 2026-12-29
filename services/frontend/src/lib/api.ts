import "server-only";
import {
  ActivitiesApi,
  BookingsApi,
  Configuration,
  LocationsApi,
  TenantsApi,
} from "@/api/generated";

const configuration = new Configuration({
  basePath: process.env.API_URL ?? "http://localhost:8000",
});

export const activitiesApi = new ActivitiesApi(configuration);
export const bookingsApi = new BookingsApi(configuration);
export const locationsApi = new LocationsApi(configuration);
export const tenantsApi = new TenantsApi(configuration);
