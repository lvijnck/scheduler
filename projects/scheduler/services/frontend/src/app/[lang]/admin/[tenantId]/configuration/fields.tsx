import { type ComponentProps, useId } from "react";
import type { ActivityRead, ResourceRead } from "@/api/generated";
import { Input } from "@/components/ui/input";
import type { Dictionary } from "@/lib/dictionary";
import { Choice } from "../choice";

type Named = { id: string; name: string };
type Props = { t: Dictionary["admin"] };

export function Field({
  label,
  ...input
}: { label: string } & ComponentProps<typeof Input>) {
  return (
    <label className="grid gap-1.5">
      <span className="font-medium">{label}</span>
      <Input
        className="h-10 border-0 bg-panel px-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        {...input}
      />
    </label>
  );
}

function ChoiceField({
  label,
  name,
  options,
  value,
}: {
  label: string;
  name: string;
  options: Named[];
  /** The one that is chosen at first. */
  value?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <Choice
        name={name}
        defaultValue={value}
        options={options}
        trigger={{ id }}
        className="w-full"
      />
    </div>
  );
}

const Name = ({ t, name }: Props & { name?: string }) => (
  <Field
    label={t.name}
    name="name"
    defaultValue={name}
    required
    maxLength={200}
    autoComplete="off"
  />
);

export function ActivityFields({
  t,
  activity,
  resources,
  linked,
}: Props & {
  activity?: ActivityRead;
  resources: (Named & { location: string })[];
  linked: string[];
}) {
  const price = { type: "number", min: 0, step: 0.01, inputMode: "decimal" };
  return (
    <>
      <Name t={t} name={activity?.name} />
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
          {...(price as ComponentProps<typeof Input>)}
        />
        <Field
          label={t.pricePerPerson}
          name="pricePerPerson"
          defaultValue={activity?.pricePerPerson ?? undefined}
          {...(price as ComponentProps<typeof Input>)}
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
}

export function ResourceFields({
  t,
  resource,
  locations,
  locationId,
}: Props & {
  resource?: ResourceRead;
  locations: Named[];
  /** The one that is chosen at first. */
  locationId?: string;
}) {
  return (
    <>
      <Name t={t} name={resource?.name} />
      {/* The API cannot move a resource. */}
      {!resource && (
        <ChoiceField
          label={t.location}
          name="location"
          options={locations}
          value={locationId}
        />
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
}

export function OpeningHoursFields({
  t,
  days,
  slot,
  locations,
  locationId,
}: Props & {
  /** When it can repeat. */
  days: Named[];
  slot?: { when: string; from: string; until: string };
  /** To choose from, for a new one. */
  locations?: Named[];
  locationId?: string;
}) {
  return (
    <>
      {locations && (
        <ChoiceField
          label={t.location}
          name="location"
          options={locations}
          value={locationId}
        />
      )}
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
}

export function ClosingHoursFields({
  t,
  slot,
  locations,
  locationId,
}: Props & {
  /** What the form shows at first. */
  slot: { frequency: string; from: string; until: string };
  /** To choose from, for a new one. */
  locations?: Named[];
  locationId?: string;
}) {
  return (
    <>
      {locations && (
        <ChoiceField
          label={t.location}
          name="location"
          options={locations}
          value={locationId}
        />
      )}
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
}
