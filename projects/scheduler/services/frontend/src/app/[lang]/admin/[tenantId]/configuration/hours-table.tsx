"use client";

import { type ComponentProps, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DataTable } from "../data-table";

type Table = ComponentProps<typeof DataTable>;
type Hours = Pick<Table, "rows" | "empty" | "add">;

/** When locations are open, or when they are closed. */
export function HoursTable({
  open,
  closed,
  ...table
}: Omit<Table, keyof Hours | "toggle"> & { open: Hours; closed: Hours }) {
  const [view, setView] = useState("open");
  const { t } = table;
  return (
    <DataTable
      {...table}
      {...(view === "open" ? open : closed)}
      toggle={
        <ToggleGroup
          type="single"
          spacing={0}
          aria-label={t.view}
          value={view}
          // Empty when you click the chosen one again.
          onValueChange={(value) => value && setView(value)}
          className="h-10 bg-panel p-1"
        >
          {(["open", "closed"] as const).map((value) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className="h-full rounded-md! px-3! aria-checked:bg-raised"
            >
              {t[value]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      }
    />
  );
}
