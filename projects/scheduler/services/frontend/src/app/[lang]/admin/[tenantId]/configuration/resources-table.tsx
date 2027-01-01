import type { ResourceRead } from "@/api/generated";
import type { getLocations } from "@/lib/admin";
import { type Dictionary, getDictionary } from "@/lib/dictionary";
import { AssetTable } from "../asset-table";
import { Field, LocationField, type Named, NameField } from "../fields";
import { locationCell } from "../location-tag";
import { deleteResource, saveResource } from "./actions";

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  tenantId: string;
  resources: (ResourceRead & { location: Location })[];
  /** Where a new one can be. */
  locations: Location[];
  /** The one that is chosen at first. */
  location?: Location;
};

/** What guests book, per location. */
export async function ResourcesTable({
  tenantId,
  resources,
  locations,
  location,
}: Props) {
  const { admin: t } = await getDictionary();
  return (
    <AssetTable
      t={t}
      title={t.resources}
      text={t.resourcesText}
      columns={[t.resource, t.location, t.guests]}
      lists={[
        {
          name: t.resources,
          empty: t.noResources,
          add:
            locations.length > 0
              ? {
                  title: t.newResource,
                  save: saveResource.bind(null, tenantId, null),
                  fields: (
                    <ResourceFields
                      t={t}
                      locations={locations}
                      location={location}
                    />
                  ),
                }
              : undefined,
          rows: resources.map(({ location, ...resource }) => {
            const { id, name, locationId } = resource;
            return {
              id,
              name,
              search: `${name} ${location.name}`,
              cells: [
                locationCell(location),
                { show: guests(resource), sort: resource.maxCapacity },
              ],
              title: `${name} · ${location.name}`,
              edit: {
                save: saveResource.bind(null, tenantId, { id, locationId }),
                fields: <ResourceFields t={t} resource={resource} />,
              },
              remove: deleteResource.bind(null, tenantId, locationId, id),
            };
          }),
        },
      ]}
    />
  );
}

/** How many guests fit. */
export const guests = (resource: {
  minCapacity: number;
  maxCapacity: number;
}) => `${resource.minCapacity}–${resource.maxCapacity}`;

const ResourceFields = ({
  t,
  resource,
  locations,
  location,
}: {
  t: Dictionary["admin"];
  resource?: ResourceRead;
  /** To choose from, for a new one: the API cannot move a resource. */
  locations?: Named[];
  location?: Named;
}) => (
  <>
    <NameField t={t} name={resource?.name} />
    {locations && (
      <LocationField t={t} locations={locations} location={location} />
    )}
    <div className="grid grid-cols-2 items-end gap-3">
      <Field
        label={t.minGuests}
        name="min"
        type="number"
        min={1}
        defaultValue={resource?.minCapacity ?? 1}
        required
      />
      <Field
        label={t.maxGuests}
        name="max"
        type="number"
        min={1}
        defaultValue={resource?.maxCapacity}
        required
      />
    </div>
  </>
);
