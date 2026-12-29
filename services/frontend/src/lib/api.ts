import "server-only";
import { Configuration, LocationsApi } from "@/api/generated";

const configuration = new Configuration({
  basePath: process.env.API_URL ?? "http://localhost:8000",
});

export const locationsApi = new LocationsApi(configuration);
