"use client";

import { TZDate } from "@date-fns/tz";
import { ArrowLeft, ArrowRight, ChevronDown, Minus, Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useActionState, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { book, type Result } from "./actions";
import { OptionGroup } from "./option-group";
import { Stage } from "./stage";
import { startTimes, type OpeningHours } from "./start-times";

type Location = OpeningHours & { id: string; name: string };
type Activity = {
  id: string;
  name: string;
  durationMinutes: number;
  groups: { locationId: string; min: number; max: number }[];
};
type Props = {
  tenantId: string;
  locations: Location[];
  activities: Activity[];
  now: number;
};

const STEPS = ["Your booking", "Your details"];
const TONES = 4;
const textButton =
  "h-auto min-h-11 gap-2 px-0 text-base font-medium underline decoration-transparent decoration-[1.5px] underline-offset-[7px] hover:bg-transparent hover:decoration-current";
const field =
  "h-11 rounded-none border-0 border-b border-foreground px-0 text-base placeholder:text-muted-foreground focus-visible:shadow-[inset_0_-2px_0_currentColor] focus-visible:ring-0 md:text-base";

const duration = (minutes: number) =>
  [
    [Math.floor(minutes / 60), "h"],
    [minutes % 60, "min"],
  ]
    .filter(([amount]) => amount)
    .map((part) => part.join(" "))
    .join(" ");

export function BookingForm({ tenantId, locations, activities, now }: Props) {
  const search = useSearchParams();
  const [step, setStep] = useState(0);
  const [chosenDay, setDay] = useState<Date>();
  const [chosenStart, setStart] = useState<number>();
  const [chosenPeople, setPeople] = useState(2);
  const [needsTime, setNeedsTime] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  // A choice that is no longer possible, falls back to the first that is.
  const location =
    locations.find(({ id }) => id === search.get("location")) ?? locations[0];
  const possible = activities.filter((a) =>
    a.groups.some((group) => group.locationId === location.id),
  );
  const activity =
    possible.find(({ id }) => id === search.get("activity")) ?? possible[0];

  const groups = activity.groups.filter((g) => g.locationId === location.id);
  const largest = Math.max(...groups.map((group) => group.max));
  const sizes = Array.from({ length: largest }, (_, i) => i + 1).filter((n) =>
    groups.some((group) => group.min <= n && n <= group.max),
  );
  const people = sizes.includes(chosenPeople) ? chosenPeople : sizes[0];
  const size = sizes.indexOf(people);

  const timesOn = (day: Date) =>
    startTimes(location, day, activity.durationMinutes, now);
  const local = new TZDate(now, location.timezone);
  const later = (days: number) =>
    new Date(local.getFullYear(), local.getMonth(), local.getDate() + days);
  const today = later(0);
  let daysUntilOpen = 0;
  while (daysUntilOpen < 365 && !timesOn(later(daysUntilOpen)).length)
    daysUntilOpen++;
  const firstDay = later(daysUntilOpen);
  const day = chosenDay && timesOn(chosenDay).length ? chosenDay : firstDay;
  const times = timesOn(day);
  const start = times.find((time) => +time === chosenStart);
  const time = (date: Date) =>
    date.toLocaleTimeString("en-GB", {
      timeZone: location.timezone,
      timeStyle: "short",
    });
  const date = (options: Intl.DateTimeFormatOptions) =>
    day.toLocaleDateString("en-GB", options);
  const when = `${date({ weekday: "short", day: "numeric", month: "long" })}${start ? `, ${time(start)}` : ""}`;

  const [result, submit, pending] = useActionState<Result, FormData>(
    book.bind(null, {
      tenantId,
      locationId: location.id,
      activityId: activity.id,
      startsAt: start?.toISOString() ?? "",
      people,
    }),
    { status: "new" },
  );
  const refused =
    result.status === "refused" && result.startsAt === start?.toISOString();

  function choose(name: "location" | "activity", id: string) {
    const next = new URLSearchParams(search);
    next.set(name, id);
    window.history.replaceState(null, "", `?${next}`);
  }

  // The panel changes: start at the top again, with the focus on its new title.
  function go(to: number) {
    if (to === 1 && !start) return setNeedsTime(true);
    flushSync(() => setStep(to));
    window.scrollTo({ top: 0, behavior: "instant" });
    panel.current
      ?.querySelector<HTMLElement>("[data-step]:not([hidden]) h1")
      ?.focus({ preventScroll: true });
  }

  const summary = (
    <details className="group rounded-lg bg-raised px-3.5">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-lg [&::-webkit-details-marker]:hidden">
        <strong className="font-medium">{when}</strong>
        <span className="flex items-center gap-2">
          Details
          <ChevronDown
            className="size-[18px] transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </span>
      </summary>
      <dl className="pb-3">
        {[
          ["Location", location.name],
          ["Activity", activity.name],
          ["Duration", duration(activity.durationMinutes)],
          ["People", people],
        ].map(([name, value]) => (
          <div key={name} className="flex justify-between gap-5 py-px">
            <dt>{name}</dt>
            <dd className="min-w-0 text-right wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );

  return (
    <div
      data-tone={activities.indexOf(activity) % TONES}
      className="relative min-h-svh bg-background text-foreground transition-colors duration-500"
    >
      <header className="absolute inset-x-0 top-0 z-10 px-[max(5vw,20px)] py-3 lg:py-5">
        <p className="flex min-h-12 items-center text-2xl font-medium tracking-[-0.045em] lg:min-h-14 lg:text-[1.75rem]">
          {location.name}
        </p>
      </header>

      <main className="grid lg:h-svh lg:grid-cols-[minmax(0,1fr)_max(440px,36vw)]">
        <div className="relative isolate h-[50svh] overflow-hidden lg:h-svh">
          <Stage
            weekday={date({ weekday: "long" })}
            day={date({ day: "numeric" })}
            month={date({ month: "short" })}
            time={start && time(start)}
          />
          <p className="absolute bottom-2.5 left-[max(5vw,20px)] leading-snug lg:bottom-8 lg:text-[1.0625rem]">
            <strong className="block font-medium">
              {activity.name}, {duration(activity.durationMinutes)}
            </strong>
            {when}
          </p>
        </div>

        <div
          ref={panel}
          className="relative z-1 mx-3 mt-4 mb-9 flex flex-col rounded-lg bg-panel px-5 py-6 transition-colors duration-500 lg:mt-24 lg:mr-[max(5vw,20px)] lg:mb-7 lg:ml-0 lg:max-h-[calc(100svh-124px)] lg:self-start lg:p-8"
        >
          {result.status === "booked" ? (
            <div className="grid gap-6" role="status">
              <div>
                <h1 className="text-2xl font-medium tracking-[-0.03em]">
                  See you {date({ weekday: "long" })}
                </h1>
                <p className="mt-2">
                  Your booking is confirmed. Write down the day and time: we do
                  not send an email yet.
                </p>
              </div>
              {summary}
            </div>
          ) : (
            <>
              <ol
                className="mb-6 grid flex-none grid-cols-2 gap-3.5"
                aria-label="Steps"
              >
                {STEPS.map((name, i) => (
                  <li key={name}>
                    <button
                      type="button"
                      aria-current={step === i ? "step" : undefined}
                      onClick={() => step !== i && go(i)}
                      className="group flex min-h-11 w-full cursor-pointer items-center gap-2.5 border-b-2 pb-2 text-left transition-colors hover:border-foreground/55 aria-[current]:border-foreground aria-[current]:font-medium"
                    >
                      <span className="grid size-6 flex-none place-items-center rounded-full text-sm leading-none ring-1 ring-line ring-inset group-aria-[current]:bg-foreground group-aria-[current]:text-panel group-aria-[current]:ring-0">
                        {i + 1}
                      </span>
                      {name}
                    </button>
                  </li>
                ))}
              </ol>

              {/* Both steps stay on the page, so that nothing typed or chosen gets lost. */}
              <div
                data-step
                hidden={step !== 0}
                className="flex min-h-0 flex-col [&[hidden]]:hidden"
              >
                <h1 className="sr-only" tabIndex={-1}>
                  Choose what and when
                </h1>
                <div className="-mx-3.5 grid min-h-0 gap-6 px-3.5 pb-5 lg:overflow-y-auto lg:overscroll-contain lg:[mask:linear-gradient(#000_calc(100%-32px),transparent)] lg:[scrollbar-color:var(--line)_transparent] lg:[scrollbar-width:thin]">
                  <OptionGroup
                    title="Location"
                    value={location.id}
                    onChange={(id) => choose("location", id)}
                    options={locations.map(({ id, name }) => ({
                      id,
                      label: name,
                    }))}
                  />
                  <OptionGroup
                    title="Activity"
                    value={activity.id}
                    onChange={(id) => choose("activity", id)}
                    options={activities.map((a) => ({
                      id: a.id,
                      label: a.name,
                      disabled: !possible.includes(a),
                    }))}
                  />
                  <section>
                    <h2 className="mb-1.5 font-medium" id="people">
                      People
                    </h2>
                    <div
                      role="group"
                      aria-labelledby="people"
                      className="-ml-3 flex items-center"
                    >
                      <Button
                        variant="ghost"
                        className="size-11"
                        aria-label="Fewer people"
                        disabled={size === 0}
                        onClick={() => setPeople(sizes[size - 1])}
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <output className="min-w-8 text-center font-medium tabular-nums">
                        {people}
                      </output>
                      <Button
                        variant="ghost"
                        className="size-11"
                        aria-label="More people"
                        disabled={size === sizes.length - 1}
                        onClick={() => setPeople(sizes[size + 1])}
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </div>
                  </section>
                  <section>
                    <h2 className="mb-1.5 font-medium">Day</h2>
                    <Calendar
                      key={location.id}
                      mode="single"
                      required
                      weekStartsOn={1}
                      today={today}
                      defaultMonth={day}
                      startMonth={today}
                      endMonth={
                        new Date(today.getFullYear() + 1, today.getMonth())
                      }
                      selected={day}
                      onSelect={setDay}
                      disabled={(d) => timesOn(d).length === 0}
                      showOutsideDays={false}
                      className="w-full bg-transparent p-0 [--cell-radius:999px] [--cell-size:--spacing(10)]"
                      classNames={{
                        root: "w-full",
                        caption_label: "text-base font-medium",
                        today: "font-medium",
                        day: "group/day flex-1 p-0 text-center",
                        weekday: "flex-1 text-sm font-normal",
                        week: "mt-1 flex w-full",
                        disabled: "opacity-70",
                      }}
                    />
                  </section>
                  {times.length > 0 ? (
                    <OptionGroup
                      title="Time"
                      value={start ? String(+start) : ""}
                      onChange={(id) => {
                        setDay(day);
                        setStart(Number(id));
                        setNeedsTime(false);
                      }}
                      options={times.map((t) => ({
                        id: String(+t),
                        label: time(t),
                      }))}
                    />
                  ) : (
                    <p>There is no time for this activity in the next year.</p>
                  )}
                </div>
                <div className="flex flex-none items-center justify-between gap-5">
                  <p role="alert">
                    {needsTime && !start && "Choose a time first."}
                  </p>
                  <Button
                    variant="ghost"
                    className={cn(textButton, "group")}
                    onClick={() => go(1)}
                  >
                    Next
                    <ArrowRight
                      className="size-[1.15em] transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </div>

              <div
                data-step
                hidden={step !== 1}
                className="-mx-3.5 grid min-h-0 gap-6 px-3.5 lg:overflow-y-auto [&[hidden]]:hidden"
              >
                <h1 className="sr-only" tabIndex={-1}>
                  Your details
                </h1>
                {summary}
                <form action={submit} className="grid gap-3.5">
                  <Input
                    name="name"
                    placeholder="Name"
                    aria-label="Name"
                    autoComplete="name"
                    maxLength={200}
                    required
                    defaultValue={result.typed?.name}
                    className={field}
                  />
                  <Input
                    name="email"
                    type="email"
                    placeholder="Email"
                    aria-label="Email"
                    autoComplete="email"
                    maxLength={320}
                    required
                    defaultValue={result.typed?.email}
                    className={field}
                  />
                  <Input
                    name="phone"
                    type="tel"
                    placeholder="Phone (optional)"
                    aria-label="Phone (optional)"
                    autoComplete="tel"
                    maxLength={50}
                    defaultValue={result.typed?.phone}
                    className={field}
                  />
                  <p role="alert" className="min-h-6">
                    {refused && !pending && result.message}
                  </p>
                  <div className="flex justify-between gap-5">
                    <Button
                      variant="ghost"
                      className={cn(textButton, "group")}
                      onClick={() => go(0)}
                      type="button"
                    >
                      <ArrowLeft
                        className="size-[1.15em] transition-transform group-hover:-translate-x-1"
                        aria-hidden="true"
                      />
                      Back
                    </Button>
                    <Button
                      variant="ghost"
                      type="submit"
                      className={cn(textButton, "group")}
                      disabled={pending || !start}
                    >
                      {pending ? "Booking…" : "Book"}
                      <ArrowRight
                        className="size-[1.15em] transition-transform group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </form>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
