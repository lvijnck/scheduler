/** The name of a location, with a dot in its colour. */
export const LocationTag = ({
  name,
  color,
}: {
  name: string;
  color: string;
}) => (
  <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[13px] text-foreground">
    <span
      aria-hidden
      className="size-2 rounded-full"
      style={{ background: color }}
    />
    {name}
  </span>
);
