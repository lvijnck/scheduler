"use client";

import { TZDate } from "@date-fns/tz";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { enGB, nlBE } from "react-day-picker/locale";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import type { Color } from "@/lib/colors";
import type { Dictionary } from "@/lib/dictionary";
import { LANGUAGES } from "@/lib/languages";
import { cn } from "@/lib/utils";
import { book, hold, type Result } from "./actions";
import { ColorPicker } from "./color-picker";
import { iso, nearestDay } from "./days";
import { Dropdown } from "./dropdown";
import { OptionGroup } from "./option-group";
import { useAnswers } from "./use-answers";

type Location = { id: string; name: string; timezone: string };
type Activity = {
  id: string;
  name: string;
  durationMinutes: number;
  /** In euros: a group pays the base price plus the price per person for everyone. */
  basePrice: number;
  pricePerPerson: number;
  groups: { locationId: string; min: number; max: number }[];
};
type Props = {
  t: Dictionary;
  tenantId: string;
  business: string;
  maxDaysAhead: number;
  locations: Location[];
  activities: Activity[];
  now: number;
  savedColor: Color;
};

const width = "w-full lg:w-[calc(max(440px,36vw)-max(5vw,20px))]";
/** Fades in from the side that you move to: 1 is forward, -1 is back and 0 is not at all. */
const slide = (direction: number) =>
  direction !== 0 &&
  cn(
    "duration-300 animate-in fade-in motion-reduce:animate-none",
    direction > 0 ? "slide-in-from-right-3" : "slide-in-from-left-3",
  );
/** Slides open or shut. What is inside stays on the page, so use `inert` when it is shut. */
const drawer = (open: boolean) =>
  cn(
    "grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:duration-[1ms] [&>*]:min-h-0 [&>*]:overflow-hidden",
    open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
  );
const stepper =
  "size-11 border-0 hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:not-aria-[haspopup]:translate-y-0";
const textButton =
  "h-auto min-h-11 gap-2 px-0 text-base font-medium underline decoration-transparent decoration-[1.5px] underline-offset-[7px] hover:bg-transparent hover:decoration-current aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:decoration-transparent aria-disabled:[&_svg]:translate-x-0!";
const field =
  "h-11 rounded-none border-0 border-b border-foreground px-0 text-base placeholder:text-muted-foreground focus-visible:shadow-[inset_0_-2px_0_currentColor] focus-visible:ring-0 md:text-base";

export function BookingForm({
  t,
  tenantId,
  business,
  maxDaysAhead,
  locations,
  activities,
  now,
  savedColor,
}: Props) {
  const search = useSearchParams();
  const [color, setColor] = useState(savedColor);
  const [step, setStep] = useState(0);
  const [stepMove, setStepMove] = useState(0);
  const [dayMove, setDayMove] = useState(0);
  const [chosenDay, setDay] = useState<Date>();
  const [chosenMonth, setMonth] = useState<Date>();
  const [choosingDay, setChoosingDay] = useState(true);
  const [chosenStart, setStart] = useState<number>();
  const [chosenPeople, setPeople] = useState(2);
  const [needsTime, setNeedsTime] = useState(false);
  const [detailsValid, setDetailsValid] = useState(false);
  const [heldUntil, setHeldUntil] = useState<Date>();
  const [notHeld, setNotHeld] = useState<{
    choice: string;
    error: keyof Dictionary["errors"];
  }>();
  const [holding, startHolding] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const dayPicker = useRef<HTMLDivElement>(null);
  const dayButton = useRef<HTMLButtonElement>(null);
  const timePicker = useRef<HTMLDivElement>(null);
  const lastDay = useRef<Date>(undefined);
  const { answers, ask, retry } = useAnswers();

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

  // What the page needs from the server now: the days of a month and the times of a day.
  const needed: string[] = [];
  const url = (what: string) =>
    `book/${what}&${new URLSearchParams({ location: location.id, activity: activity.id })}`;
  const answer = (url: string) => {
    needed.push(url);
    const found = answers[url];
    return found === "failed" ? undefined : found;
  };
  const daysIn = (month: Date) =>
    answer(url(`available-days?month=${iso(month).slice(0, 7)}`));
  const timesUrl = (day: Date) => url(`start-times?day=${iso(day)}`);

  const local = new TZDate(now, location.timezone);
  const later = (days: number) =>
    new Date(local.getFullYear(), local.getMonth(), local.getDate() + days);
  const today = later(0);
  const range: [Date, Date] = [today, later(maxDaysAhead)];
  const firstDay = nearestDay(later(-1), 1, range, daysIn);
  const times =
    chosenDay && answer(timesUrl(chosenDay))?.map((time) => new Date(time));
  // While it loads, a chosen day stays chosen.
  const day =
    chosenDay &&
    times?.length !== 0 &&
    daysIn(chosenDay)?.includes(iso(chosenDay)) !== false
      ? chosenDay
      : undefined;
  const previousDay = day && nearestDay(day, -1, range, daysIn);
  const nextDay = day && nearestDay(day, 1, range, daysIn);
  const month = chosenMonth ?? day ?? firstDay ?? today;
  const daysOfMonth = daysIn(month);
  const failed = needed.some((url) => answers[url] === "failed");
  const loading = needed.some((url) => !(url in answers));
  useEffect(() => needed.forEach((url) => void ask(url)));

  const calendarOpen = choosingDay || !day;
  const start = times?.find((time) => +time === chosenStart);
  const time = (date: Date) =>
    date.toLocaleTimeString(t.locale, {
      timeZone: location.timezone,
      timeStyle: "short",
    });
  const date = (options: Intl.DateTimeFormatOptions) =>
    day?.toLocaleDateString(t.locale, options) ?? "";
  const when = `${date({ weekday: "short", day: "numeric", month: "long" })}${start ? `, ${time(start)}` : ""}`;

  const euros = (amount: number) =>
    amount.toLocaleString(t.locale, { style: "currency", currency: "EUR" });
  const price = activity.basePrice + activity.pricePerPerson * people;
  const total = euros(price);
  /** Leaves out what is zero, unless the activity is free. */
  const prices = ({ basePrice, pricePerPerson }: Activity) =>
    [
      (basePrice || !pricePerPerson) && euros(basePrice),
      pricePerPerson && `${euros(pricePerPerson)} ${t.perPerson}`,
    ]
      .filter(Boolean)
      .join(" + ");

  const duration = (minutes: number) =>
    [
      [Math.floor(minutes / 60), t.hours],
      [minutes % 60, t.minutes],
    ]
      .filter(([amount]) => amount)
      .map((part) => part.join(" "))
      .join(" ");

  const choice = {
    tenantId,
    locationId: location.id,
    activityId: activity.id,
    startsAt: start?.toISOString() ?? "",
    people,
  };
  const choiceKey = JSON.stringify(choice);
  const [result, submit, pending] = useActionState<Result, FormData>(
    book.bind(null, choice),
    { status: "new" },
  );
  const refused =
    result.status === "refused" && result.startsAt === start?.toISOString();

  function choose(name: "location" | "activity", id: string) {
    const next = new URLSearchParams(search);
    next.set(name, id);
    window.history.replaceState(null, "", `?${next}`);
    if (name === "location") setMonth(undefined);
  }

  /** Shows a day together with its times, so nothing moves twice. */
  async function chooseDay(next: Date) {
    lastDay.current = next;
    await ask(timesUrl(next));
    if (lastDay.current !== next) return; // another day was chosen meanwhile
    flushSync(() => {
      setDayMove(day ? Math.sign(+next - +day) : 0);
      setDay(next);
      setMonth(undefined);
      setChoosingDay(false);
    });
  }

  function chooseColor(next: Color) {
    setColor(next);
    document.cookie = `color=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  function go(to: number) {
    if (to > 0 && !start) return setNeedsTime(true);
    if (step > 0) return show(to);
    startHolding(async () => {
      const { error, heldUntil } = await hold(choice);
      setNotHeld(error && { choice: choiceKey, error });
      if (error) return;
      setHeldUntil(heldUntil ?? undefined);
      show(to);
    });
  }

  // The panel changes: start at the top again, with the focus on its new title.
  function show(to: number) {
    const incomplete = to === 2 && !form.current?.checkValidity();
    const next = incomplete ? 1 : to;
    flushSync(() => {
      setStepMove(next - step);
      // The browser may have filled in the details itself.
      setDetailsValid(form.current?.checkValidity() ?? false);
      setDayMove(0);
      setStep(next);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
    panel.current
      ?.querySelector<HTMLElement>("[data-step]:not([hidden]) h1")
      ?.focus({ preventScroll: true });
    if (incomplete) form.current?.reportValidity();
  }

  const summary = (
    <details
      // Once booked, the day and time have to be visible.
      open={result.status === "booked"}
      className={cn("group rounded-lg bg-raised px-3.5", slide(stepMove))}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-lg [&::-webkit-details-marker]:hidden">
        <strong className="font-medium">
          {t.total}: {total}
        </strong>
        <span className="flex items-center gap-2">
          {t.details}
          <ChevronDown
            className="size-[18px] transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </span>
      </summary>
      <dl className="pb-3">
        {[
          [t.day, when],
          [t.location, location.name],
          [t.activity, activity.name],
          [t.duration, duration(activity.durationMinutes)],
          [t.people, people],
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
      data-color={color}
      className="flex min-h-svh flex-col items-center gap-3 bg-background p-3 text-foreground transition-colors duration-500 lg:justify-center"
    >
      <header className={width}>
        <p className="truncate text-center text-xl leading-8 font-medium tracking-[-0.03em]">
          {business}
        </p>
      </header>
      <main className={width}>
        <div
          ref={panel}
          className="flex flex-col rounded-lg bg-panel px-5 py-6 transition-colors duration-500 lg:max-h-[calc(100svh-168px)] lg:p-8"
        >
          {result.status === "booked" ? (
            <div className="grid gap-6" role="status">
              <div>
                <h1 className="text-2xl font-medium tracking-[-0.03em]">
                  {t.bookedTitle.replace("{day}", date({ weekday: "long" }))}
                </h1>
                <p className="mt-2">{t.booked}</p>
              </div>
              {summary}
            </div>
          ) : (
            <>
              <ol
                className="mb-6 grid flex-none grid-cols-3 gap-2.5 sm:gap-3.5"
                aria-label={t.steps}
              >
                {[t.step1, t.step2, t.step3].map((name, i) => (
                  <li key={name}>
                    <button
                      type="button"
                      aria-current={step === i ? "step" : undefined}
                      onClick={() => step !== i && go(i)}
                      className="group flex min-h-11 w-full cursor-pointer items-center gap-1.5 border-b-2 text-sm sm:gap-2.5 sm:text-base pb-2 text-left transition-colors hover:border-foreground/55 aria-[current]:border-foreground aria-[current]:font-medium"
                    >
                      <span className="grid size-6 flex-none place-items-center rounded-full text-sm leading-none ring-1 ring-line ring-inset group-aria-[current]:bg-foreground group-aria-[current]:text-panel group-aria-[current]:ring-0">
                        {i + 1}
                      </span>
                      {name}
                    </button>
                  </li>
                ))}
              </ol>

              {/* All steps stay on the page, so that nothing typed or chosen gets lost. */}
              <div
                data-step
                hidden={step !== 0}
                className={cn(
                  "flex min-h-0 flex-col [&[hidden]]:hidden",
                  slide(stepMove),
                )}
              >
                <h1 className="sr-only" tabIndex={-1}>
                  {t.step1Title}
                </h1>
                <div className="-mx-3.5 grid min-h-0 grid-cols-1 gap-6 px-3.5 pb-5 lg:overflow-y-auto lg:overscroll-contain lg:scroll-fade lg:[scrollbar-color:var(--line)_transparent] lg:[scrollbar-width:thin]">
                  <Dropdown
                    title={t.location}
                    color={color}
                    value={location.id}
                    onChange={(id) => choose("location", id)}
                    options={locations.map(({ id, name }) => ({
                      id,
                      label: name,
                    }))}
                  />
                  <Dropdown
                    title={t.activity}
                    color={color}
                    value={activity.id}
                    onChange={(id) => choose("activity", id)}
                    options={activities.map((a) => ({
                      id: a.id,
                      label: a.name,
                      detail: prices(a),
                      disabled: !possible.includes(a),
                    }))}
                  />
                  <section>
                    <h2 className="mb-1.5 font-medium" id="people">
                      {t.people}
                    </h2>
                    <div
                      role="group"
                      aria-labelledby="people"
                      className="flex items-center justify-between rounded-lg bg-raised"
                    >
                      <Button
                        variant="ghost"
                        className={cn(stepper, "rounded-r-none")}
                        aria-label={t.fewerPeople}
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
                        className={cn(stepper, "rounded-l-none")}
                        aria-label={t.morePeople}
                        disabled={size === sizes.length - 1}
                        onClick={() => setPeople(sizes[size + 1])}
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </div>
                  </section>
                  <section>
                    <h2 className="mb-1.5 font-medium" id="day">
                      {t.day}
                    </h2>
                    {failed ? (
                      <p role="alert" className="mb-3">
                        {t.notLoaded}{" "}
                        <button
                          type="button"
                          onClick={retry}
                          className="cursor-pointer font-medium underline decoration-[1.5px] underline-offset-[7px]"
                        >
                          {t.retry}
                        </button>
                      </p>
                    ) : (
                      !loading &&
                      !firstDay && <p className="mb-3">{t.noTimes}</p>
                    )}
                    <div
                      ref={dayPicker}
                      className="scroll-mb-8 rounded-lg bg-raised"
                    >
                      <div
                        className={drawer(!calendarOpen)}
                        inert={calendarOpen}
                      >
                        <div>
                          {day && (
                            <div
                              role="group"
                              aria-labelledby="day"
                              className="flex"
                            >
                              <Button
                                variant="ghost"
                                className={cn(stepper, "rounded-r-none")}
                                aria-label={t.previousDay}
                                disabled={!previousDay}
                                onClick={() =>
                                  previousDay && chooseDay(previousDay)
                                }
                              >
                                <ChevronLeft aria-hidden="true" />
                              </Button>
                              <button
                                ref={dayButton}
                                type="button"
                                aria-labelledby="day chosen-day"
                                aria-expanded={false}
                                onClick={(event) => {
                                  flushSync(() => setChoosingDay(true));
                                  // This button is gone now. Without a mouse, go on from the chosen day.
                                  if (event.detail === 0)
                                    dayPicker.current
                                      ?.querySelector<HTMLElement>(
                                        "[data-selected-single=true]",
                                      )
                                      ?.focus({ preventScroll: true });
                                }}
                                className="flex h-11 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 transition-colors outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                              >
                                <span
                                  id="chosen-day"
                                  aria-live="polite"
                                  className="truncate font-medium"
                                >
                                  <span
                                    key={+day}
                                    className={cn(
                                      "inline-block",
                                      slide(dayMove),
                                    )}
                                  >
                                    {date({
                                      weekday: "long",
                                      day: "numeric",
                                      month: "long",
                                    })}
                                  </span>
                                </span>
                                <ChevronDown
                                  className="size-[18px] flex-none"
                                  aria-hidden="true"
                                />
                              </button>
                              <Button
                                variant="ghost"
                                className={cn(stepper, "rounded-l-none")}
                                aria-label={t.nextDay}
                                disabled={!nextDay}
                                onClick={() => nextDay && chooseDay(nextDay)}
                              >
                                <ChevronRight aria-hidden="true" />
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                      <div
                        className={drawer(calendarOpen)}
                        inert={!calendarOpen}
                        onTransitionEnd={(event) => {
                          if (event.target !== event.currentTarget) return;
                          // What just appeared can be outside the panel.
                          const shown = calendarOpen ? dayPicker : timePicker;
                          shown.current?.scrollIntoView({
                            block: "nearest",
                            behavior: "smooth",
                          });
                        }}
                      >
                        <div>
                          <Calendar
                            aria-busy={!daysOfMonth}
                            mode="single"
                            required
                            locale={t.locale === "nl-BE" ? nlBE : enGB}
                            today={today}
                            month={month}
                            onMonthChange={setMonth}
                            startMonth={today}
                            endMonth={later(maxDaysAhead)}
                            selected={day}
                            onSelect={async (day) => {
                              await chooseDay(day);
                              // The calendar had the focus and is gone now.
                              dayButton.current?.focus({ preventScroll: true });
                            }}
                            disabled={(d) => !daysOfMonth?.includes(iso(d))}
                            showOutsideDays={false}
                            className="w-full bg-transparent p-3 [--cell-radius:999px] [--cell-size:--spacing(10)] [&_button:not([data-selected-single=true]):hover]:bg-hover"
                            classNames={{
                              root: "w-full",
                              caption_label: "text-base font-medium",
                              today: "font-medium",
                              day: "group/day flex-1 p-0 text-center",
                              weekday: "flex-1 text-sm font-normal",
                              week: "mt-1 flex w-full",
                              disabled: "opacity-50",
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </section>
                  {!calendarOpen && (
                    <div ref={timePicker} className="scroll-mb-8">
                      <div
                        key={+(day ?? 0)}
                        className={cn(
                          "duration-300 animate-in fade-in motion-reduce:animate-none",
                          slide(dayMove),
                        )}
                      >
                        <OptionGroup
                          title={t.time}
                          value={start ? String(+start) : ""}
                          onChange={(id) => {
                            setStart(Number(id));
                            setNeedsTime(false);
                          }}
                          options={(times ?? []).map((t) => ({
                            id: String(+t),
                            label: time(t),
                          }))}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex flex-none items-center justify-between gap-5">
                  <p role="alert">
                    {needsTime && !start && t.chooseTime}
                    {notHeld?.choice === choiceKey &&
                      !holding &&
                      t.errors[notHeld.error]}
                  </p>
                  <Button
                    variant="ghost"
                    className={cn(textButton, "group")}
                    disabled={holding}
                    // Not `disabled`: a click says what is missing.
                    aria-disabled={!start}
                    onClick={() => go(1)}
                  >
                    {t.next}
                    <ArrowRight
                      className="size-[1.15em] transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </div>

              <form
                ref={form}
                action={submit}
                onInput={(event) =>
                  setDetailsValid(event.currentTarget.checkValidity())
                }
                hidden={step === 0}
                className="-mx-3.5 grid min-h-0 gap-6 px-3.5 lg:overflow-y-auto [&[hidden]]:hidden"
                onSubmit={(event) => {
                  if (step === 2) return;
                  event.preventDefault();
                  go(2);
                }}
              >
                {summary}
                <div
                  data-step
                  hidden={step !== 1}
                  className={cn(
                    "grid gap-3.5 [&[hidden]]:hidden",
                    slide(stepMove),
                  )}
                >
                  <h1 className="sr-only" tabIndex={-1}>
                    {t.step2Title}
                  </h1>
                  {heldUntil && (
                    <p>
                      {t.held.replace(
                        "{time}",
                        // On the guest's own clock.
                        heldUntil.toLocaleTimeString(t.locale, {
                          timeStyle: "short",
                        }),
                      )}
                    </p>
                  )}
                  <Input
                    name="name"
                    placeholder={t.name}
                    aria-label={t.name}
                    autoComplete="name"
                    maxLength={200}
                    required
                    defaultValue={result.typed?.name}
                    className={field}
                  />
                  <Input
                    name="email"
                    type="email"
                    placeholder={t.email}
                    aria-label={t.email}
                    autoComplete="email"
                    maxLength={320}
                    required
                    defaultValue={result.typed?.email}
                    className={field}
                  />
                  <Input
                    name="phone"
                    type="tel"
                    placeholder={t.phone}
                    aria-label={t.phone}
                    autoComplete="tel"
                    maxLength={50}
                    defaultValue={result.typed?.phone}
                    className={field}
                  />
                  <div className="mt-3.5 flex justify-between gap-5">
                    <Button
                      variant="ghost"
                      type="button"
                      className={cn(textButton, "group")}
                      onClick={() => go(0)}
                    >
                      <ArrowLeft
                        className="size-[1.15em] transition-transform group-hover:-translate-x-1"
                        aria-hidden="true"
                      />
                      {t.back}
                    </Button>
                    <Button
                      variant="ghost"
                      type="submit"
                      aria-disabled={!detailsValid}
                      className={cn(textButton, "group")}
                    >
                      {t.next}
                      <ArrowRight
                        className="size-[1.15em] transition-transform group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </div>
                <div
                  data-step
                  hidden={step !== 2}
                  className={cn(
                    "grid gap-3.5 [&[hidden]]:hidden",
                    slide(stepMove),
                  )}
                >
                  <h1 className="font-medium outline-none" tabIndex={-1}>
                    {t.step3Title}
                  </h1>
                  <p>{price ? t.payment : t.free}</p>
                  <p role="alert" className="min-h-6">
                    {refused &&
                      !pending &&
                      result.error &&
                      t.errors[result.error]}
                  </p>
                  <div className="flex justify-between gap-5">
                    <Button
                      variant="ghost"
                      type="button"
                      className={cn(textButton, "group")}
                      onClick={() => go(1)}
                    >
                      <ArrowLeft
                        className="size-[1.15em] transition-transform group-hover:-translate-x-1"
                        aria-hidden="true"
                      />
                      {t.back}
                    </Button>
                    <Button
                      variant="ghost"
                      type="submit"
                      className={cn(textButton, "group")}
                      disabled={pending || !start}
                    >
                      {pending
                        ? t.booking
                        : price
                          ? t.pay.replace("{total}", total)
                          : t.book}
                      <ArrowRight
                        className="size-[1.15em] transition-transform group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </main>
      <footer className={cn(width, "flex items-center justify-end gap-4")}>
        <nav aria-label={t.language} className="flex gap-4">
          {LANGUAGES.map((language) => (
            <Link
              key={language}
              href={`/${language}/${tenantId}/book?${search}`}
              hrefLang={language}
              aria-current={t.locale.startsWith(language) || undefined}
              className="flex min-h-11 items-center uppercase underline decoration-transparent decoration-[1.5px] underline-offset-[7px] hover:decoration-line aria-[current]:font-medium aria-[current]:decoration-current"
            >
              {language}
            </Link>
          ))}
        </nav>
        <ColorPicker t={t} value={color} onChange={chooseColor} />
      </footer>
    </div>
  );
}
