import {
  ActivitiesApi,
  type Configuration,
  ResourcesApi,
} from "@/api/generated";
import type { getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { priceText } from "@/lib/prices";
import { PageHeader } from "../page-header";
import { DataTable } from "../data-table";
import { LocationTag } from "../location-tag";
import {
  deleteActivity,
  deleteResource,
  saveActivity,
  saveResource,
} from "./actions";
import { AddDialog, RowActions } from "./dialogs";
import { ActivityFields, ResourceFields } from "./fields";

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
  const { admin: t, locale, minutes, perPerson } = await getDictionary();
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
  const choices = allResources.map((resource) => ({
    id: resource.id,
    name: resource.name,
    location: resource.location.name,
  }));
  const euros = (amount: number) =>
    amount.toLocaleString(locale, { style: "currency", currency: "EUR" });
  // A new activity starts with the resources of the open location.
  const preset = location ? resources.map(({ id }) => id) : [];
  return (
    <>
      <PageHeader
        tenantId={tenantId}
        location={location}
        title={t.configuration}
      />
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <DataTable
          t={t}
          title={t.resources}
          text={t.resourcesText}
          columns={[t.resource, t.location, t.guests]}
          empty={t.noResources}
          add={
            locations.length > 0 && (
              <AddDialog
                t={t}
                title={t.newResource}
                save={saveResource.bind(null, tenantId, null)}
              >
                <ResourceFields
                  t={t}
                  locations={locations.map(({ id, name }) => ({ id, name }))}
                  locationId={(location ?? locations[0]).id}
                />
              </AddDialog>
            )
          }
          rows={resources.map(({ location: { name, color }, ...resource }) => {
            const activities = allActivities.filter((a) =>
              a.resources.some((r) => r.id === resource.id),
            );
            return {
              id: resource.id,
              name: resource.name,
              search: [
                resource.name,
                name,
                ...activities.map((a) => a.name),
              ].join(" "),
              cells: [
                { show: <LocationTag name={name} color={color} />, sort: name },
                { show: guests(resource), sort: resource.maxCapacity },
              ],
              details: [
                {
                  label: t.activities,
                  value:
                    activities.length === 0 ? (
                      "—"
                    ) : (
                      <span className="grid gap-2">
                        {activities.map(({ id, name }) => (
                          <span key={id}>{name}</span>
                        ))}
                      </span>
                    ),
                },
              ],
              actions: (
                <RowActions
                  t={t}
                  title={`${resource.name} · ${name}`}
                  save={saveResource.bind(null, tenantId, {
                    id: resource.id,
                    locationId: resource.locationId,
                  })}
                  remove={deleteResource.bind(
                    null,
                    tenantId,
                    resource.locationId,
                    resource.id,
                  )}
                >
                  <ResourceFields t={t} resource={resource} locations={[]} />
                </RowActions>
              ),
            };
          })}
        />
        <DataTable
          t={t}
          title={t.activities}
          text={t.activitiesText}
          columns={[t.activity, t.duration, t.price]}
          empty={t.noActivities}
          add={
            <AddDialog
              t={t}
              title={t.newActivity}
              // Nothing is linked yet, also not what is chosen at first.
              save={saveActivity.bind(null, tenantId, null, [])}
            >
              <ActivityFields t={t} resources={choices} linked={preset} />
            </AddDialog>
          }
          rows={activities.map((activity) => {
            const { id, name, basePrice, pricePerPerson } = activity;
            const linked = allResources.filter((resource) =>
              activity.resources.some((r) => r.id === resource.id),
            );
            const linkedIds = linked.map(({ id }) => id);
            const hasPrice = basePrice != null || pricePerPerson != null;
            return {
              id,
              name,
              search: [
                name,
                ...linked.flatMap((r) => [r.name, r.location.name]),
              ].join(" "),
              cells: [
                {
                  show: `${activity.durationMinutes} ${minutes}`,
                  sort: activity.durationMinutes,
                },
                {
                  show:
                    priceText(
                      {
                        basePrice: basePrice ?? 0,
                        pricePerPerson: pricePerPerson ?? 0,
                        hasPrice,
                      },
                      euros,
                      perPerson,
                    ) || "—",
                  // What one person pays.
                  sort: hasPrice
                    ? (basePrice ?? 0) + (pricePerPerson ?? 0)
                    : undefined,
                },
              ],
              details: [
                {
                  label: t.resources,
                  value:
                    linked.length === 0 ? (
                      "—"
                    ) : (
                      <span className="grid gap-2">
                        {linked.map((r) => (
                          <span
                            key={r.id}
                            className="flex flex-wrap items-center gap-2"
                          >
                            <LocationTag
                              name={r.location.name}
                              color={r.location.color}
                            />
                            {r.name},{" "}
                            {t.guestCount.replace("{count}", guests(r))}
                          </span>
                        ))}
                      </span>
                    ),
                },
              ],
              actions: (
                <RowActions
                  t={t}
                  title={name}
                  save={saveActivity.bind(null, tenantId, id, linkedIds)}
                  remove={deleteActivity.bind(null, tenantId, id)}
                >
                  <ActivityFields
                    t={t}
                    activity={activity}
                    resources={choices}
                    linked={linkedIds}
                  />
                </RowActions>
              ),
            };
          })}
        />
      </div>
    </>
  );
}

const guests = (resource: { minCapacity: number; maxCapacity: number }) =>
  `${resource.minCapacity}–${resource.maxCapacity}`;
