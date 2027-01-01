import type { getLocations } from "@/lib/admin";
import { type Dictionary, getDictionary } from "@/lib/dictionary";
import { AssetTable } from "../asset-table";
import { dayOf } from "../days";
import { ChoiceField, Field, LocationField, type Named } from "../fields";
import { locationCell } from "../location-tag";
import {
  deleteClosingHours,
  deleteOpeningHours,
  saveClosingHours,
  saveOpeningHours,
} from "./actions";
import { closingFormValues, formValues } from "./opening-hours";

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  tenantId: string;
  /** Where new hours can be. */
  locations: Location[];
  /** The only one to show the hours of, and the one that is chosen at first. */
  location?: Location;
};

/** When locations are open, and when they are closed. */
export async function HoursTable({ tenantId, locations, location }: Props) {
  const { admin: t, locale } = await getDictionary();
  const shown = location ? [location] : locations;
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
  const openingHours = shown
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
  const today = dayOf(new Date(), shown[0]?.timezone ?? "UTC");
  const closingHours = shown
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
    <AssetTable
      t={t}
      title={t.general}
      text={t.generalText}
      columns={[t.when, t.location, t.hours]}
      sortBy={{ column: 1, desc: false }}
      lists={[
        {
          name: t.open,
          empty: t.noHours,
          add:
            locations.length > 0
              ? {
                  title: t.newHours,
                  save: saveOpeningHours.bind(null, tenantId, null),
                  fields: (
                    <>
                      <LocationField
                        t={t}
                        locations={locations}
                        location={location}
                      />
                      <OpeningHoursFields t={t} days={days} />
                    </>
                  ),
                }
              : undefined,
          rows: openingHours.map(({ id, location, values, date, day }) => {
            const hours = `${values.from}–${values.until}`;
            return {
              id,
              name: day.name,
              search: `${day.name} ${location.name} ${hours}`,
              cells: [locationCell(location), { show: hours, sort: hours }],
              details: [{ label: t.startsOn, value: date }],
              title: `${day.name} · ${location.name}`,
              edit: {
                save: saveOpeningHours.bind(null, tenantId, {
                  id,
                  locationId: location.id,
                }),
                fields: (
                  <OpeningHoursFields
                    t={t}
                    days={days.includes(day) ? days : [day, ...days]}
                    slot={values}
                  />
                ),
              },
              remove: deleteOpeningHours.bind(null, tenantId, location.id, id),
            };
          }),
        },
        {
          name: t.closed,
          empty: t.noClosing,
          add:
            locations.length > 0
              ? {
                  title: t.newClosing,
                  save: saveClosingHours.bind(null, tenantId, null),
                  fields: (
                    <>
                      <LocationField
                        t={t}
                        locations={locations}
                        location={location}
                      />
                      <ClosingHoursFields
                        t={t}
                        slot={{
                          frequency: "once",
                          from: `${today}T00:00`,
                          until: `${today}T23:59`,
                        }}
                      />
                    </>
                  ),
                }
              : undefined,
          rows: closingHours.map(
            ({ id, location, values, name, hours, startsAt, from, until }) => ({
              id,
              name,
              search: `${name} ${location.name} ${hours}`,
              cells: [
                locationCell(location),
                { show: hours, sort: startsAt.getTime() },
              ],
              details: [
                { label: t.from, value: from },
                { label: t.until, value: until },
              ],
              title: `${name} · ${location.name}`,
              edit: {
                save: saveClosingHours.bind(null, tenantId, {
                  id,
                  locationId: location.id,
                }),
                fields: <ClosingHoursFields t={t} slot={values} />,
              },
              remove: deleteClosingHours.bind(null, tenantId, location.id, id),
              removeText: t.removeClosingText,
            }),
          ),
        },
      ]}
    />
  );
}

const OpeningHoursFields = ({
  t,
  days,
  slot,
}: {
  t: Dictionary["admin"];
  /** When it can repeat. */
  days: Named[];
  slot?: { when: string; from: string; until: string };
}) => (
  <>
    <ChoiceField
      label={t.when}
      name="when"
      options={days}
      value={slot?.when ?? "daily"}
    />
    <div className="grid grid-cols-2 items-end gap-3">
      <Field
        label={t.from}
        name="from"
        type="time"
        defaultValue={slot?.from}
        required
      />
      <Field
        label={t.until}
        name="until"
        type="time"
        defaultValue={slot?.until}
        required
      />
    </div>
  </>
);

const ClosingHoursFields = ({
  t,
  slot,
}: {
  t: Dictionary["admin"];
  /** What the form shows at first. */
  slot: { frequency: string; from: string; until: string };
}) => (
  <>
    <Field
      label={t.from}
      name="from"
      type="datetime-local"
      defaultValue={slot.from}
      required
    />
    <Field
      label={t.until}
      name="until"
      type="datetime-local"
      defaultValue={slot.until}
      required
    />
    <ChoiceField
      label={t.repeat}
      name="frequency"
      options={Object.entries(t.frequencies).map(([id, name]) => ({
        id,
        name,
      }))}
      value={slot.frequency}
    />
    <p className="text-muted-foreground">{t.closingText}</p>
  </>
);
