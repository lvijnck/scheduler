import type { CalendarOptions } from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { XIcon } from "lucide-react";
import { EventCalendarViews } from "@/components/ui/event-calendar-views";
import { cn } from "@/lib/utils";

const plugins = [dayGridPlugin, timeGridPlugin];

/** FullCalendar in our style, without a toolbar. */
export function EventCalendar({
  className,
  ...options
}: Omit<CalendarOptions, "class" | "className"> & { className?: string }) {
  return (
    <div className={cn("bg-background", className)}>
      <EventCalendarViews
        plugins={plugins}
        popoverCloseContent={() => (
          <XIcon className="size-5 text-muted-foreground group-hover:text-foreground" />
        )}
        {...options}
      />
    </div>
  );
}
