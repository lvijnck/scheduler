"use client";

import enGb from "@fullcalendar/react/locales/en-gb";
import nl from "@fullcalendar/react/locales/nl";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { View } from "./views";

// Only in the browser: its dates have other spaces than those of the server, which React sees as an error.
const EventCalendar = dynamic(
  () =>
    import("@/components/event-calendar").then((file) => file.EventCalendar),
  { ssr: false, loading: () => <Skeleton className="h-180 rounded-lg" /> },
);

const TIME = { hour: "2-digit", minute: "2-digit" } as const;

type Props = {
  locale: string;
  timeZone: string;
  date: string;
  view: View;
  hours: [number, number];
  events: {
    id: string;
    start: string;
    end: string;
    title: string;
    color: string;
    details: string;
    /** The location is closed, so it is not a booking. */
    closed?: boolean;
  }[];
};

/** The bookings in the period of the URL. It reads that once, so give it a key. */
export function BookingsCalendar({
  locale,
  timeZone,
  date,
  view,
  hours,
  events,
}: Props) {
  return (
    <EventCalendar
      initialView={view}
      initialDate={date}
      locales={[nl, enGb]}
      locale={locale}
      timeZone={timeZone}
      events={events}
      height="auto"
      borderless
      className="rounded-lg p-4 [--background:var(--raised)] [--destructive:var(--brand)]"
      // Room for the text of a booking of 15 minutes.
      slotMinHeight={48}
      eventMinHeight={24}
      // The title of the page already tells the day.
      dayHeaders={view !== "timeGridDay"}
      eventDisplay="block"
      slotEventOverlap={false}
      displayEventEnd={false}
      views={{ timeGrid: { displayEventEnd: true } }}
      blockEventClass={({ event }) =>
        cn(
          "relative border border-transparent",
          event.extendedProps.closed
            ? "bg-panel bg-[repeating-linear-gradient(-45deg,transparent_0_5px,var(--hover)_5px_6px)]"
            : "bg-white shadow-sm",
        )
      }
      eventContent={({ event, timeText, isShort, view }) => {
        const { details } = event.extendedProps;
        const inMonth = view.type === "dayGridMonth";
        return (
          <span
            title={[event.title, details, timeText].filter(Boolean).join(" · ")}
            className={cn(
              "flex min-w-0 grow text-xs text-muted-foreground *:truncate",
              inMonth || isShort
                ? "items-center gap-1.5 px-1"
                : "flex-col gap-0.5",
            )}
          >
            <span className="shrink-0 max-w-full font-medium text-foreground">
              <span
                aria-hidden
                className="mr-1.5 inline-block size-2 rounded-full"
                style={{ background: event.color }}
              />
              {event.title}
            </span>
            {inMonth && <span className="shrink-0">{timeText}</span>}
            <span>{details}</span>
            {!inMonth && !isShort && <span>{timeText}</span>}
          </span>
        );
      }}
      slotMinTime={{ hours: hours[0] }}
      slotMaxTime={{ hours: hours[1] }}
      eventTimeFormat={TIME}
      slotHeaderFormat={TIME}
      nowIndicator
      allDaySlot={false}
    />
  );
}
