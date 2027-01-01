import type { ComponentProps } from "react";
import type { ActivityRead, ResourceRead } from "@/api/generated";
import type { Input } from "@/components/ui/input";
import type { getLocations } from "@/lib/admin";
import { type Dictionary, getDictionary } from "@/lib/dictionary";
import { priceText } from "@/lib/prices";
import { AssetTable } from "../asset-table";
import { Field, type Named, NameField } from "../fields";
import { LocationTag } from "../location-tag";
import { deleteActivity, saveActivity } from "./actions";
import { guests } from "./resources-table";

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  tenantId: string;
  activities: ActivityRead[];
  /** Of every location, because an activity can be at more than one. */
  resources: (ResourceRead & { location: Location })[];
  /** The resources that a new activity starts with. */
  preset: string[];
};

/** What guests can do, and with which resources. */
export async function ActivitiesTable({
  tenantId,
  activities,
  resources,
  preset,
}: Props) {
  const { admin: t, locale, minutes, perPerson } = await getDictionary();
  const choices = resources.map(({ id, name, location }) => ({
    id,
    name,
    location: location.name,
  }));
  const euros = (amount: number) =>
    amount.toLocaleString(locale, { style: "currency", currency: "EUR" });
  return (
    <AssetTable
      t={t}
      title={t.activities}
      text={t.activitiesText}
      columns={[t.activity, t.duration, t.price]}
      lists={[
        {
          name: t.activities,
          empty: t.noActivities,
          add: {
            title: t.newActivity,
            // Nothing is linked yet, also not what is chosen at first.
            save: saveActivity.bind(null, tenantId, null, []),
            fields: (
              <ActivityFields t={t} resources={choices} linked={preset} />
            ),
          },
          rows: activities.map((activity) => {
            const { id, name, basePrice, pricePerPerson } = activity;
            const linked = resources.filter((resource) =>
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
              edit: {
                save: saveActivity.bind(null, tenantId, id, linkedIds),
                fields: (
                  <ActivityFields
                    t={t}
                    activity={activity}
                    resources={choices}
                    linked={linkedIds}
                  />
                ),
              },
              remove: deleteActivity.bind(null, tenantId, id),
            };
          }),
        },
      ]}
    />
  );
}

const PRICE: ComponentProps<typeof Input> = {
  type: "number",
  min: 0,
  step: 0.01,
  inputMode: "decimal",
};

const ActivityFields = ({
  t,
  activity,
  resources,
  linked,
}: {
  t: Dictionary["admin"];
  activity?: ActivityRead;
  resources: (Named & { location: string })[];
  linked: string[];
}) => (
  <>
    <NameField t={t} name={activity?.name} />
    <Field
      label={t.durationMinutes}
      name="duration"
      type="number"
      min={1}
      max={10080}
      defaultValue={activity?.durationMinutes}
      required
    />
    <div className="grid grid-cols-2 items-end gap-3">
      <Field
        label={t.basePrice}
        name="basePrice"
        defaultValue={activity?.basePrice ?? undefined}
        {...PRICE}
      />
      <Field
        label={t.pricePerPerson}
        name="pricePerPerson"
        defaultValue={activity?.pricePerPerson ?? undefined}
        {...PRICE}
      />
    </div>
    <fieldset>
      <legend className="mb-1.5 font-medium">{t.resources}</legend>
      {resources.length === 0 && t.noResources}
      {resources.map(({ id, name, location }) => (
        <label key={id} className="flex min-h-10 items-center gap-3">
          <input
            type="checkbox"
            name="resource"
            value={id}
            defaultChecked={linked.includes(id)}
            className="size-4 accent-primary"
          />
          {location} · {name}
        </label>
      ))}
    </fieldset>
  </>
);
