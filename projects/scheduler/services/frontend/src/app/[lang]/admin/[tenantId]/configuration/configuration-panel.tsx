import {
  ActivitiesApi,
  type Configuration,
  ResourcesApi,
} from "@/api/generated";
import { getCompanyAdmin, type getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { Field } from "../fields";
import { PageHeader } from "../page-header";
import { Panel } from "../panel";
import { SaveForm } from "../save-form";
import { saveBookingPage } from "./actions";
import { ActivitiesTable } from "./activities-table";
import { HoursTable } from "./hours-table";
import { ResourcesTable } from "./resources-table";

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  api: Configuration;
  tenantId: string;
  /** All of them, because an activity can be at more than one. */
  locations: Location[];
  /** The one it is about: only its resources, and what guests can do there. */
  location?: Location;
};

export async function ConfigurationPanel({
  api,
  tenantId,
  locations,
  location,
}: Props) {
  const { admin: t } = await getDictionary();
  const { company } = await getCompanyAdmin(tenantId);
  // shortcut: the first 100 activities, and resources per location. Load more pages when a company has more.
  const [{ items: allActivities }, ...pages] = await Promise.all([
    new ActivitiesApi(api).listActivities({
      tenantId,
      size: 100,
      sort: "name",
    }),
    ...locations.map(({ id }) =>
      new ResourcesApi(api).listResources({
        tenantId,
        locationId: id,
        size: 100,
        sort: "name",
      }),
    ),
  ]);
  const allResources = pages.flatMap(({ items }, i) =>
    items.map((resource) => ({ ...resource, location: locations[i] })),
  );
  const isHere = (resource: { locationId: string }) =>
    !location || resource.locationId === location.id;
  const resources = allResources.filter(isHere);
  const activities = allActivities.filter(
    (activity) => !location || activity.resources.some(isHere),
  );
  return (
    <>
      <PageHeader
        tenantId={tenantId}
        location={location}
        title={t.configuration}
      />
      <div className="grid gap-3 xl:grid-cols-2">
        <ResourcesTable
          tenantId={tenantId}
          resources={resources}
          locations={locations}
          location={location}
        />
        <ActivitiesTable
          tenantId={tenantId}
          activities={activities}
          resources={allResources}
          // A new activity starts with the resources of the open location.
          preset={location ? resources.map(({ id }) => id) : []}
        />
        <HoursTable
          tenantId={tenantId}
          locations={locations}
          location={location}
        />
        <Panel title={t.bookingPage} text={t.bookingPageText}>
          <SaveForm t={t} save={saveBookingPage.bind(null, tenantId)}>
            <Field
              label={t.maxDaysAhead}
              name="maxDaysAhead"
              type="number"
              min={1}
              max={3650}
              defaultValue={company.maxDaysAhead}
              required
            />
          </SaveForm>
        </Panel>
      </div>
    </>
  );
}
