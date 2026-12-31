import { Plus } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { lang } from "next/root-params";
import type { ComponentProps } from "react";
import type { BookingRead } from "@/api/generated";
import { Button } from "@/components/ui/button";
import type { getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { DataTable } from "./data-table";
import { LocationTag } from "./location-tag";

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  tenantId: string;
  bookings: (Omit<BookingRead, "location"> & {
    location: Location;
    activity: string;
  })[];
  /** Whether to show a column for the location. */
  withLocation: boolean;
} & Pick<
  ComponentProps<typeof DataTable>,
  "title" | "text" | "empty" | "limit" | "withColumnMenu"
> & {
    /** The first one that starts on top, instead of the last. */
    soonestFirst?: boolean;
  };

/** Bookings, with the button to add one: guests and staff use the same page for that, because it knows what is free. */
export async function BookingsTable({
  tenantId,
  bookings,
  withLocation,
  soonestFirst,
  ...table
}: Props) {
  const { admin: t, locale } = await getDictionary();
  const when = (time: Date, { timezone }: Location) =>
    time.toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    });
  return (
    <DataTable
      t={t}
      {...table}
      filter={t.activity}
      sortBy={{ column: 1, desc: !soonestFirst }}
      columns={[
        t.customer,
        t.time,
        t.activity,
        ...(withLocation ? [t.location] : []),
        t.price,
      ]}
      add={
        <Button
          asChild
          size="icon"
          className="size-10 bg-panel bg-clip-border text-foreground hover:bg-muted"
        >
          <Link
            href={`/${await lang()}/${tenantId}/book` as Route}
            target="_blank"
            aria-label={t.newBooking}
            title={t.newBooking}
          >
            <Plus aria-hidden />
          </Link>
        </Button>
      }
      rows={bookings.map((booking) => ({
        id: booking.id,
        name: booking.name,
        group: booking.activity,
        search: [
          booking.name,
          booking.email,
          booking.phone,
          booking.activity,
          booking.location.name,
        ].join(" "),
        cells: [
          {
            show: when(booking.startsAt, booking.location),
            sort: booking.startsAt.getTime(),
          },
          { show: booking.activity, sort: booking.activity },
          ...(withLocation
            ? [
                {
                  show: <LocationTag {...tag(booking.location)} />,
                  sort: booking.location.name,
                },
              ]
            : []),
          {
            show:
              booking.price?.toLocaleString(locale, {
                style: "currency",
                currency: "EUR",
              }) ?? "—",
            sort: booking.price ?? undefined,
          },
        ],
        details: [
          { label: t.guests, value: booking.people },
          { label: t.end, value: when(booking.endsAt, booking.location) },
          {
            label: t.email,
            value: (
              <a
                href={`mailto:${booking.email}`}
                className="break-all underline underline-offset-4"
              >
                {booking.email}
              </a>
            ),
          },
          {
            label: t.phone,
            value: booking.phone ? (
              <a
                href={`tel:${booking.phone}`}
                className="underline underline-offset-4"
              >
                {booking.phone}
              </a>
            ) : (
              "—"
            ),
          },
          {
            label: t.bookedOn,
            value: when(booking.createdAt, booking.location),
          },
        ],
      }))}
    />
  );
}

const tag = ({ name, color }: Location) => ({ name, color });
