import { type ComponentProps, useId } from "react";
import type { ActivityRead, ResourceRead } from "@/api/generated";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Dictionary } from "@/lib/dictionary";

type Named = { id: string; name: string };
type Props = { t: Dictionary["admin"] };

export function Field({
  label,
  ...input
}: { label: string } & ComponentProps<typeof Input>) {
  return (
    <label className="grid gap-1.5">
      {label}
      <Input
        className="h-10 focus-visible:border-foreground/25 focus-visible:ring-foreground/8"
        {...input}
      />
    </label>
  );
}

/** A list to choose one from. */
function Choice({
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
      <label htmlFor={id}>{label}</label>
      <Select name={name} defaultValue={value}>
        <SelectTrigger id={id} className="w-full data-[size=default]:h-10">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(({ id, name }) => (
            <SelectItem key={id} value={id}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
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
        <legend className="mb-1.5">{t.resources}</legend>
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
        <Choice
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
        <Choice
          label={t.location}
          name="location"
          options={locations}
          value={locationId}
        />
      )}
      <Choice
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
