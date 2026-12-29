import { cn } from "@/lib/utils";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type Item = { name: string; startMinute: number };
type Props = {
  title: string;
  /** The first and last moment of the day that can be booked. */
  from: number;
  to: number;
  start: number;
  end: number;
  items: Item[];
  time: (date: Date) => string;
};

/** Where the activity is in the day, and below that when each of its items starts. */
export function Timeline({ title, from, to, start, end, items, time }: Props) {
  const at = (moment: number) => `${((moment - from) / (to - from)) * 100}%`;
  const parts = items.map((item, i) => ({
    name: item.name,
    start: start + item.startMinute * MINUTE,
    end: i + 1 < items.length ? start + items[i + 1].startMinute * MINUTE : end,
    // Neighbours differ, so that a break stands out between two games.
    shade: i % 2 ? "bg-foreground/35" : "bg-foreground",
  }));
  // At most five labels, so that they fit next to each other on a phone.
  const step = Math.ceil((to - from) / HOUR / 4) * HOUR;
  const labels = [0, 1, 2, 3, 4]
    .map((i) => from + i * step)
    .filter((moment, i) => i === 0 || moment <= to - step / 2);

  return (
    <section>
      <h2 className="mb-1.5 font-medium">{title}</h2>
      <div aria-hidden="true" className="mb-3">
        <div className="relative h-8 overflow-hidden rounded-lg bg-raised">
          {parts.map((part) => (
            <span
              key={part.start}
              className={cn("absolute inset-y-0", part.shade)}
              style={{
                left: at(part.start),
                right: `calc(100% - ${at(part.end)})`,
              }}
            />
          ))}
        </div>
        <div className="relative h-6 text-sm tabular-nums">
          {labels.map((moment) => (
            <span
              key={moment}
              className="absolute border-l border-line pt-1 pl-1"
              style={{ left: at(moment) }}
            >
              {time(new Date(moment))}
            </span>
          ))}
        </div>
      </div>
      <ol>
        {parts.map((part) => (
          <li key={part.start} className="flex items-center gap-3 py-1">
            <span
              aria-hidden="true"
              className={cn("size-2.5 flex-none rounded-full", part.shade)}
            />
            <span className="min-w-0 flex-1 wrap-anywhere">{part.name}</span>
            <span className="tabular-nums">
              {time(new Date(part.start))} – {time(new Date(part.end))}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
