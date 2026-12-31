"use client";

import enGb from "@fullcalendar/react/locales/en-gb";
import nl from "@fullcalendar/react/locales/nl";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { VIEWS } from "./views";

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
  view: (typeof VIEWS)[number];
  hours: [number, number];
  events: {
    id: string;
    start: string;
    end: string;
    title: string;
  }[];
};

/** The period is in the URL, so it stays when you open another location. */
export function BookingsCalendar({
  locale,
  timeZone,
  date,
  view,
  hours,
  events,
}: Props) {
  const router = useRouter();
  // Next.js keeps pages that you leave. Start again when you return, or it shows the old period.
  const [visit, setVisit] = useState(0);
  useEffect(() => () => setVisit((visit) => visit + 1), []);
  return (
    <EventCalendar
      key={visit}
      availableViews={[...VIEWS]}
      initialView={view}
      initialDate={date}
      locales={[nl, enGb]}
      locale={locale}
      timeZone={timeZone}
      events={events}
      height="auto"
      borderless
      className="overflow-clip rounded-lg [--background:var(--raised)] [--destructive:var(--brand)]"
      eventColor="var(--brand)"
      eventMinHeight={24}
      eventDisplay="block"
      slotEventOverlap={false}
      displayEventEnd={false}
      slotMinTime={{ hours: hours[0] }}
      slotMaxTime={{ hours: hours[1] }}
      eventTimeFormat={TIME}
      slotHeaderFormat={TIME}
      nowIndicator
      allDaySlot={false}
      datesSet={(info) => {
        const shown = info.view.calendar
          .getDate()
          .toLocaleDateString("sv-SE", { timeZone });
        if (shown !== date || info.view.type !== view)
          router.replace(`?view=${info.view.type}&date=${shown}`, {
            scroll: false,
          });
      }}
    />
  );
}
