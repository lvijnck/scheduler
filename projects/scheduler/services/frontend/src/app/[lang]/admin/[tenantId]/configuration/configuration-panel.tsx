import {
  ActivitiesApi,
  type Configuration,
  ResourcesApi,
} from "@/api/generated";
import { Card } from "@/components/ui/card";
import { getCompanyAdmin, type getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { priceText } from "@/lib/prices";
import { PageHeader } from "../page-header";
import { DataTable } from "../data-table";
import { dayOf } from "../days";
import { LocationTag } from "../location-tag";
import {
  deleteActivity,
  deleteClosingHours,
  deleteOpeningHours,
  deleteResource,
  saveActivity,
  saveBookingPage,
  saveClosingHours,
  saveOpeningHours,
  saveResource,
} from "./actions";
import { BookingPageForm } from "./booking-page-form";
import { AddDialog, RowActions } from "./dialogs";
import {
  ActivityFields,
  ClosingHoursFields,
  OpeningHoursFields,
  ResourceFields,
} from "./fields";
import { HoursTable } from "./hours-table";
import { closingFormValues, formValues } from "./opening-hours";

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
  const choices = allResources.map((resource) => ({
    id: resource.id,
    name: resource.name,
    location: resource.location.name,
  }));
  const euros = (amount: number) =>
    amount.toLocaleString(locale, { style: "currency", currency: "EUR" });
  // A new activity starts with the resources of the open location.
  const preset = location ? resources.map(({ id }) => id) : [];
  // 1 January 2024 was a Monday.
  const days = [
    { id: "daily", name: t.repeats.daily },
    ...[1, 2, 3, 4, 5, 6, 7].map((day) => ({
      id: String(day),
      name: t.repeats.weekly.replace(
        "{day}",
        new Date(Date.UTC(2024, 0, day)).toLocaleDateString(locale, {
          weekday: "long",
          timeZone: "UTC",
        }),
      ),
    })),
  ];
  const openingHours = (location ? [location] : locations)
    .flatMap((location) =>
      location.openingSlots.map((slot) => {
        const values = formValues(slot, location.timezone);
        const date = slot.startsAt.toLocaleDateString(locale, {
          dateStyle: "medium",
          timeZone: location.timezone,
        });
        const day = days.find(({ id }) => id === values.when) ?? {
          id: values.when,
          name: t.repeats[slot.frequency].replace("{date}", date),
        };
        return { id: slot.id, location, values, date, day };
      }),
    )
    .sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day));
  const today = dayOf(
    new Date(),
    (location ?? locations[0])?.timezone ?? "UTC",
  );
  const closingHours = (location ? [location] : locations)
    .flatMap((location) =>
      location.closingSlots.map(({ id, startsAt, endsAt, frequency }) => {
        const text = (options: Intl.DateTimeFormatOptions) =>
          new Intl.DateTimeFormat(locale, {
            ...options,
            timeZone: location.timezone,
          });
        return {
          id,
          location,
          startsAt,
          values: closingFormValues(
            { startsAt, endsAt, frequency },
            location.timezone,
          ),
          name: t.repeats[frequency]
            .replace("{day}", text({ weekday: "long" }).format(startsAt))
            .replace("{date}", text({ dateStyle: "medium" }).format(startsAt)),
          from: text({ dateStyle: "medium", timeStyle: "short" }).format(
            startsAt,
          ),
          until: text({ dateStyle: "medium", timeStyle: "short" }).format(
            endsAt,
          ),
          // With the dates when it lasts for more than one day.
          hours: text(
            dayOf(startsAt, location.timezone) ===
              dayOf(endsAt, location.timezone)
              ? { timeStyle: "short" }
              : {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                },
          ).formatRange(startsAt, endsAt),
        };
      }),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return (
    <>
      <PageHeader
        tenantId={tenantId}
        location={location}
        title={t.configuration}
      />
      <div className="grid gap-3 xl:grid-cols-2">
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
        <HoursTable
          t={t}
          title={t.general}
          text={t.generalText}
          columns={[t.when, t.location, t.hours]}
          sortBy={{ column: 1, desc: false }}
          open={{
            empty: t.noHours,
            add: locations.length > 0 && (
              <AddDialog
                t={t}
                title={t.newHours}
                save={saveOpeningHours.bind(null, tenantId, null)}
              >
                <OpeningHoursFields
                  t={t}
                  days={days}
                  locations={locations.map(({ id, name }) => ({ id, name }))}
                  locationId={(location ?? locations[0]).id}
                />
              </AddDialog>
            ),
            rows: openingHours.map(({ id, location, values, date, day }) => {
              const hours = `${values.from}–${values.until}`;
              return {
                id,
                name: day.name,
                search: `${day.name} ${location.name} ${hours}`,
                cells: [
                  {
                    show: (
                      <LocationTag
                        name={location.name}
                        color={location.color}
                      />
                    ),
                    sort: location.name,
                  },
                  { show: hours, sort: hours },
                ],
                details: [{ label: t.startsOn, value: date }],
                actions: (
                  <RowActions
                    t={t}
                    title={`${day.name} · ${location.name}`}
                    save={saveOpeningHours.bind(null, tenantId, {
                      id,
                      locationId: location.id,
                    })}
                    remove={deleteOpeningHours.bind(
                      null,
                      tenantId,
                      location.id,
                      id,
                    )}
                  >
                    <OpeningHoursFields
                      t={t}
                      days={days.includes(day) ? days : [day, ...days]}
                      slot={values}
                    />
                  </RowActions>
                ),
              };
            }),
          }}
          closed={{
            empty: t.noClosing,
            add: locations.length > 0 && (
              <AddDialog
                t={t}
                title={t.newClosing}
                save={saveClosingHours.bind(null, tenantId, null)}
              >
                <ClosingHoursFields
                  t={t}
                  slot={{
                    frequency: "once",
                    from: `${today}T00:00`,
                    until: `${today}T23:59`,
                  }}
                  locations={locations.map(({ id, name }) => ({ id, name }))}
                  locationId={(location ?? locations[0]).id}
                />
              </AddDialog>
            ),
            rows: closingHours.map(
              ({
                id,
                location,
                values,
                name,
                hours,
                startsAt,
                from,
                until,
              }) => ({
                id,
                name,
                search: `${name} ${location.name} ${hours}`,
                cells: [
                  {
                    show: (
                      <LocationTag
                        name={location.name}
                        color={location.color}
                      />
                    ),
                    sort: location.name,
                  },
                  { show: hours, sort: startsAt.getTime() },
                ],
                details: [
                  { label: t.from, value: from },
                  { label: t.until, value: until },
                ],
                actions: (
                  <RowActions
                    t={t}
                    title={`${name} · ${location.name}`}
                    save={saveClosingHours.bind(null, tenantId, {
                      id,
                      locationId: location.id,
                    })}
                    remove={deleteClosingHours.bind(
                      null,
                      tenantId,
                      location.id,
                      id,
                    )}
                    removeText={t.removeClosingText}
                  >
                    <ClosingHoursFields t={t} slot={values} />
                  </RowActions>
                ),
              }),
            ),
          }}
        />
        <Card className="min-w-0 gap-5 rounded-lg p-6 ring-0">
          <div>
            <h2 className="text-base font-medium">{t.bookingPage}</h2>
            <p className="mt-0.5 text-muted-foreground">{t.bookingPageText}</p>
          </div>
          <BookingPageForm
            t={t}
            maxDaysAhead={company.maxDaysAhead}
            save={saveBookingPage.bind(null, tenantId)}
          />
        </Card>
      </div>
    </>
  );
}

const guests = (resource: { minCapacity: number; maxCapacity: number }) =>
  `${resource.minCapacity}–${resource.maxCapacity}`;
