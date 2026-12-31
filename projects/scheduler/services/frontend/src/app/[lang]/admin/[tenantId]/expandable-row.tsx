"use client";

import { ChevronRight } from "lucide-react";
import { Children, type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

type Props = {
  /** The first cell. */
  name: string;
  /** What the button does, for screen readers. */
  label: string;
  /** What is not important enough for a column. */
  details: { label: string; value: ReactNode }[];
  /** The other cells. */
  children: ReactNode;
};

/** A row that shows more when you click it. */
export function ExpandableRow({ name, label, details, children }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <TableRow
        className="cursor-pointer"
        onClick={({ target, currentTarget }) => {
          // Clicks in a menu or dialog of this row arrive here too, although those are elsewhere in the page.
          if (
            target instanceof Element &&
            currentTarget.contains(target) &&
            !target.closest("button, a")
          )
            setOpen(!open);
        }}
      >
        <TableCell>
          <span className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="-ml-1.5 text-muted-foreground aria-expanded:bg-transparent aria-expanded:[&_svg]:rotate-90"
              aria-label={`${label}: ${name}`}
              aria-expanded={open}
              aria-controls={open ? id : undefined}
              onClick={() => setOpen(!open)}
            >
              <ChevronRight aria-hidden className="transition-transform" />
            </Button>
            {name}
          </span>
        </TableCell>
        {children}
      </TableRow>
      {open && (
        <TableRow id={id} className="bg-transparent!">
          <TableCell
            colSpan={1 + Children.toArray(children).length}
            className="whitespace-normal"
          >
            <dl className="flex max-w-[calc(100vw-4.5rem)] flex-wrap gap-x-10 gap-y-4 pt-1 pb-4 pl-7.5 font-normal">
              {details.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-[13px] text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5">{value}</dd>
                </div>
              ))}
            </dl>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
