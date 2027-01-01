import { type ComponentProps, useId } from "react";
import { Input } from "@/components/ui/input";
import type { Dictionary } from "@/lib/dictionary";
import { Choice } from "./choice";

export type Named = { id: string; name: string };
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

export function ChoiceField({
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

export const NameField = ({ t, name }: Props & { name?: string }) => (
  <Field
    label={t.name}
    name="name"
    defaultValue={name}
    required
    maxLength={200}
    autoComplete="off"
  />
);

/** Where something new is. The first location is chosen at first. */
export const LocationField = ({
  t,
  locations,
  location = locations[0],
}: Props & {
  locations: Named[];
  /** The one that is chosen at first instead. */
  location?: Named;
}) => (
  <ChoiceField
    label={t.location}
    name="location"
    options={locations.map(({ id, name }) => ({ id, name }))}
    value={location.id}
  />
);
