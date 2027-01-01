import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/lib/dictionary";
import { Pills } from "../nav";
import { periodOf, periodTitle, VIEWS, type View } from "./views";

type Props = {
  t: Dictionary["admin"];
  locale: string;
  view: View;
  date: string;
  today: string;
};

/** The period of the calendar: go through it, and choose how long it is. */
export function PeriodNav({ t, locale, view, date, today }: Props) {
  const { previous, next } = periodOf(view, date);
  const url = (view: View, date: string) =>
    `?view=${view}&date=${date}` as Route;
  return (
    <>
      <nav
        aria-label={t.period}
        className="flex h-11 items-center rounded-lg bg-raised p-1"
      >
        <Button asChild variant="ghost" className="h-full rounded-md px-3">
          <Link href={url(view, today)}>{t.today}</Link>
        </Button>
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="h-full rounded-md"
        >
          <Link href={url(view, previous)} aria-label={t.previous}>
            <ChevronLeft aria-hidden />
          </Link>
        </Button>
        {/* As wide as the longest one, so the arrows stay in place. */}
        <span
          aria-live="polite"
          className="min-w-42 text-center text-sm font-medium whitespace-nowrap"
        >
          {periodTitle(view, date, locale)}
        </span>
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="h-full rounded-md"
        >
          <Link href={url(view, next)} aria-label={t.next}>
            <ChevronRight aria-hidden />
          </Link>
        </Button>
      </nav>
      <Pills
        quiet
        label={`${t.period}: ${t.view}`}
        links={VIEWS.map((name) => ({
          name: t.periods[name],
          href: url(name, date),
          open: name === view,
        }))}
      />
    </>
  );
}
