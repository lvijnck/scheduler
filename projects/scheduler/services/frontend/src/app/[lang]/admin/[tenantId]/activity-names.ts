import "server-only";
import { ActivitiesApi, type Configuration } from "@/api/generated";

/** The names by id, also of deleted activities, because bookings keep those. */
export async function activityNames(api: Configuration, tenantId: string) {
  const activitiesApi = new ActivitiesApi(api);
  // shortcut: the first 100 of each. Load more pages when a company has more.
  const pages = await Promise.all(
    [false, true].map((deleted) =>
      activitiesApi.listActivities({ tenantId, size: 100, deleted }),
    ),
  );
  return new Map(
    pages.flatMap(({ items }) => items.map(({ id, name }) => [id, name])),
  );
}
