import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { lang } from "next/root-params";
import type { Configuration } from "@/api/generated";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { getLocations } from "@/lib/admin";
import { getDictionary } from "@/lib/dictionary";
import { activityNames } from "./activity-names";
import { BookingsTable } from "./bookings-table";
import { dayOf, daysFrom } from "./days";
import { loadBookings } from "./load-bookings";
import { LocationTag } from "./location-tag";
import { PageHeader } from "./page-header";

const DAYS = 30;
const CARD = "gap-0 rounded-lg p-6 ring-0";
const HERO = `${CARD} min-h-96`;

type Location = Awaited<ReturnType<typeof getLocations>>[number];
type Props = {
  api: Configuration;
  tenantId: string;
  /** At least one. */
  locations: Location[];
  /** The one it is about. Without it, it is about the whole company. */
  location?: Location;
};

export async function Dashboard({ api, tenantId, locations, location }: Props) {
  const { admin: t, locale } = await getDictionary();
  const path = `/${await lang()}/admin/${tenantId}`;
  const scope = location ? `${path}/${location.id}` : path;
  const now = new Date();
  const timeZone = locations[0].timezone;
  const [names, ...loaded] = await Promise.all([
    activityNames(api, tenantId),
    ...locations.map(({ id }) =>
      loadBookings(api, tenantId, id, now.getTime()),
    ),
  ]);

  const figures = locations.map(({ id, name, color }, index) => ({
    id,
    name,
    color,
    bookings: loaded[index].total,
    revenue: loaded[index].items
      .slice(0, 100)
      .reduce((sum, { price }) => sum + (price ?? 0), 0),
  }));
  const bookings = figures.reduce((sum, { bookings }) => sum + bookings, 0);
  const revenue = figures.reduce((sum, { revenue }) => sum + revenue, 0);
  const mostBookings = Math.max(...figures.map(({ bookings }) => bookings), 1);

  const upcoming = locations
    .flatMap((location, index) =>
      loaded[index].items
        .filter(({ startsAt }) => startsAt >= now)
        .map((booking) => ({
          ...booking,
          location,
          activity: names.get(booking.activityId) ?? "—",
          day: dayOf(booking.startsAt, location.timezone),
          time: booking.startsAt.toLocaleTimeString(locale, {
            timeStyle: "short",
            timeZone: location.timezone,
          }),
        })),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const next = upcoming.at(0);

  const today = dayOf(now, timeZone);
  const days = daysFrom(today, DAYS).map((day) => {
    const bookings = upcoming.filter((booking) => booking.day === day);
    return {
      day,
      count: bookings.length,
      parts: locations
        .map(({ id, name, color }) => ({
          id,
          name,
          color,
          count: bookings.filter(({ location }) => location.id === id).length,
        }))
        .filter(({ count }) => count > 0),
    };
  });
  const busiest = Math.max(...days.map(({ count }) => count), 1);

  const euros = (amount: number) =>
    amount.toLocaleString(locale, { style: "currency", currency: "EUR" });
  const plural = (count: number) =>
    (count === 1 ? t.oneBooking : t.bookingCount).replace(
      "{count}",
      count.toLocaleString(locale),
    );
  // The day itself has no time zone, so read and write it as UTC.
  const dayName = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Date(day).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
  const longDay = (day: string) =>
    day === today
      ? t.today
      : dayName(day, { weekday: "long", day: "numeric", month: "long" });
  const calendar = (day: string) =>
    `${scope}/calendar?view=timeGridDay&date=${day}` as Route;
  const hour = Number(
    now.toLocaleString("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone,
    }),
  );

  return (
    <>
      <PageHeader
        tenantId={tenantId}
        location={location}
        title={
          hour < 12
            ? t.goodMorning
            : hour < 18
              ? t.goodAfternoon
              : t.goodEvening
        }
      />
      <div className="grid gap-3 lg:grid-cols-12">
        <Card className={`${HERO} overflow-visible lg:col-span-7`}>
          <div className="flex flex-wrap justify-between gap-x-6 gap-y-2">
            <h2 className="text-base font-medium">{t.nextDays}</h2>
            {!location && (
              <ul className="flex flex-wrap gap-1.5">
                {locations.map(({ id, name, color }) => (
                  <li key={id}>
                    <LocationTag name={name} color={color} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="mt-2 text-5xl font-medium tracking-[-0.03em]">
            {days.reduce((sum, { count }) => sum + count, 0)}{" "}
            {t.bookings.toLowerCase()}
          </p>
          <ol className="mt-auto flex h-44 items-stretch border-b border-line pt-14">
            {days.map(({ day, count, parts }) => (
              <li key={day} className="flex flex-1">
                {count > 0 ? (
                  <Link
                    href={calendar(day)}
                    className="group relative flex flex-1 items-end justify-center rounded-t-md outline-none hover:bg-hover focus-visible:bg-hover"
                  >
                    {/* The parts are on top of each other, one per location. */}
                    <span
                      aria-hidden
                      className="flex w-2 flex-col-reverse gap-0.5 overflow-hidden rounded-t-sm"
                      style={{ height: `${(count / busiest) * 100}%` }}
                    >
                      {parts.map(({ id, color, count }) => (
                        <span
                          key={id}
                          style={{ flexGrow: count, background: color }}
                        />
                      ))}
                    </span>
                    <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 rounded-lg bg-foreground px-3 py-2 whitespace-nowrap text-background opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 group-first:translate-x-0">
                      <span className="block text-xs">
                        {dayName(day, { day: "numeric", month: "long" })}
                      </span>
                      <span className="font-semibold">{plural(count)}</span>
                      {!location &&
                        parts.map(({ id, name, color, count }) => (
                          <span
                            key={id}
                            className="flex items-center gap-1.5 text-xs"
                          >
                            <span
                              aria-hidden
                              className="size-2 rounded-full"
                              style={{ background: color }}
                            />
                            {name} {count}
                          </span>
                        ))}
                    </span>
                  </Link>
                ) : (
                  <span
                    aria-hidden
                    className="mx-auto mt-auto h-1 w-1 rounded-t-full bg-foreground/25"
                  />
                )}
              </li>
            ))}
          </ol>
          <p aria-hidden className="mt-2 flex text-xs">
            {days
              .filter((_, index) => index % 5 === 0)
              .map(({ day }) => (
                <span key={day} className="flex-1">
                  {dayName(day, { day: "numeric", month: "short" })}
                </span>
              ))}
          </p>
        </Card>

        <Card
          className={`${HERO} bg-brand bg-(image:--hero) text-primary-foreground shadow-xl shadow-brand/25 lg:col-span-5`}
        >
          <h2 className="text-base font-medium">{t.nextBooking}</h2>
          {next ? (
            <>
              <p className="mt-2 text-5xl font-medium tracking-[-0.03em]">
                {next.time}
              </p>
              <p className="mt-3 text-xl first-letter:uppercase">
                {longDay(next.day)}
              </p>
              <p className="mt-1">{next.location.name}</p>
              <div className="mt-auto pt-8">
                <p className="text-base font-medium">{next.name}</p>
                <p>
                  {next.activity} ·{" "}
                  {t.guestCount.replace("{count}", String(next.people))}
                </p>
                <Button
                  asChild
                  size="lg"
                  className="mt-5 bg-raised px-4 text-foreground hover:bg-hover"
                >
                  <Link href={calendar(next.day)}>
                    {t.openCalendar}
                    <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-2 text-xl">{t.noUpcoming}</p>
          )}
        </Card>

        <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 sm:[&>:last-child:nth-child(odd)]:col-span-2 lg:col-span-5">
          <Card className={CARD}>
            <h2 className="text-base text-muted-foreground">{t.revenue}</h2>
            <p className="mt-6 text-3xl font-medium">{euros(revenue)}</p>
            <p className="mt-1 text-muted-foreground">{t.revenueText}</p>
          </Card>
          {location ? (
            <Card className={CARD}>
              <h2 className="text-base text-muted-foreground">{t.bookings}</h2>
              <p className="mt-6 text-3xl font-medium">
                {bookings.toLocaleString(locale)}
              </p>
              <p className="mt-1 text-muted-foreground">{t.bookingsText}</p>
            </Card>
          ) : (
            <>
              <Card className={CARD}>
                <h2 className="text-base text-muted-foreground">
                  {t.locations}
                </h2>
                <p className="mt-6 text-3xl font-medium">{locations.length}</p>
                <p className="mt-1 text-muted-foreground">{plural(bookings)}</p>
              </Card>
              {figures.map(({ id, name, color, bookings, revenue }) => (
                <Link
                  key={id}
                  href={`${path}/${id}` as Route}
                  className="group rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Card className={`${CARD} h-full`}>
                    <h2 className="flex justify-between text-base text-muted-foreground">
                      {name}
                      <ArrowUpRight
                        aria-hidden
                        className="size-5 opacity-40 group-hover:opacity-100"
                      />
                    </h2>
                    <p className="mt-6 text-3xl font-medium">
                      {euros(revenue)}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {plural(bookings)}
                    </p>
                    <span
                      aria-hidden
                      className="mt-4 block h-1.5 rounded-full"
                      style={{
                        width: `${(bookings / mostBookings) * 100}%`,
                        background: color,
                      }}
                    />
                  </Card>
                </Link>
              ))}
            </>
          )}
        </div>

        <div className="grid min-w-0 lg:col-span-7">
          <BookingsTable
            tenantId={tenantId}
            title={t.upcoming}
            text={t.upcomingText}
            empty={t.noUpcoming}
            withLocation={!location}
            bookings={upcoming}
            soonestFirst
            limit={6}
          />
        </div>
      </div>
    </>
  );
}
