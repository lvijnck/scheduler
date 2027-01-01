/** The name of a location, with a dot in its colour. */
export const LocationTag = ({
  name,
  color,
}: {
  name: string;
  color: string;
}) => (
  <span className="inline-flex items-center gap-1.5 rounded-lg bg-panel px-2.5 py-1 text-[13px] text-foreground">
    <span
      aria-hidden
      className="size-2 rounded-full"
      style={{ background: color }}
    />
    {name}
  </span>
);

/** The same in a table. */
export const locationCell = ({
  name,
  color,
}: {
  name: string;
  color: string;
}) => ({ show: <LocationTag name={name} color={color} />, sort: name });
