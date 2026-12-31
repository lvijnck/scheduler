"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronsUpDown,
  Search,
} from "lucide-react";
import { type ComponentProps, type ReactNode, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Dictionary } from "@/lib/dictionary";
import { ExpandableRow } from "./expandable-row";

/** No lines, soft headers in a very light bar that line up with the names after the arrows, and only the first column in the full text colour. */
const TABLE =
  "tabular-nums [&_tr]:border-0! [&_thead_tr]:bg-transparent! [&_th]:bg-panel [&_th]:text-muted-foreground [&_th:first-child]:rounded-l-lg [&_th:first-child]:pl-9.5 [&_th:last-child]:rounded-r-lg [&_tbody_tr:hover]:bg-panel/60 [&_td]:h-14 [&_td]:text-muted-foreground [&_td:first-child]:rounded-l-lg [&_td:last-child]:rounded-r-lg [&_td:first-child]:font-medium [&_td:first-child]:text-foreground";

/** What a cell shows, and what to sort it by. Without a value it comes last. */
type Cell = { show: ReactNode; sort?: string | number };
export type Row = {
  id: string;
  name: string;
  /** For the columns after the name. */
  cells: Cell[];
  /** Everything that the search looks at. */
  search: string;
  details: ComponentProps<typeof ExpandableRow>["details"];
  /** For the filter. */
  group?: string;
  /** The menu at the end. */
  actions?: ReactNode;
};
type Props = {
  t: Dictionary["admin"];
  title: string;
  text: string;
  columns: string[];
  rows: Row[];
  /** What to say when there is nothing. */
  empty: string;
  /** The button to add something. */
  add?: ReactNode;
  /** What the groups are. Without it, there is no filter. */
  filter?: string;
  /** A menu to hide columns. */
  withColumnMenu?: boolean;
  /** The number of the column to sort by at first. */
  sortBy?: { column: number; desc: boolean };
  /** Shows only this many, without a way to see more. */
  limit?: number;
};

const SORT = {
  asc: { icon: ArrowUp, aria: "ascending" },
  desc: { icon: ArrowDown, aria: "descending" },
} as const;

/** In the filter: every group. */
const ALL = "*";

/** The table of the admin panel. Searches, filters and sorts in the rows that it gets. */
export function DataTable({
  t,
  title,
  text,
  columns,
  rows,
  empty,
  add,
  filter,
  withColumnMenu,
  sortBy = { column: 0, desc: false },
  limit,
}: Props) {
  const withActions = rows.some(({ actions }) => actions);
  // eslint-disable-next-line react-hooks/incompatible-library -- we do not use the React Compiler
  const table = useReactTable({
    data: rows,
    columns: useMemo(
      () => [
        ...columns.map((header, index): ColumnDef<Row> => ({
          id: String(index),
          header,
          accessorFn: ({ name, cells }) =>
            index ? cells[index - 1].sort : name,
          cell: ({ row }) => row.original.cells[index - 1]?.show,
          enableHiding: index > 0,
          sortUndefined: "last",
        })),
        { id: "group", accessorKey: "group", filterFn: "equals" as const },
      ],
      [columns],
    ),
    getRowId: ({ id }) => id,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    globalFilterFn: ({ original }, _column, search: string) =>
      original.search.toLowerCase().includes(search.trim().toLowerCase()),
    enableSortingRemoval: false,
    initialState: {
      sorting: [{ id: String(sortBy.column), desc: sortBy.desc }],
      columnVisibility: { group: false },
      pagination: { pageSize: limit ?? 10 },
    },
  });
  const { pageIndex, pageSize } = table.getState().pagination;
  const group = table.getColumn("group");
  const groups = [...new Set(rows.map((row) => row.group ?? ""))].sort();
  return (
    <Card className="min-w-0 gap-5 rounded-lg p-6 ring-0">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="mr-auto">
          <h2 className="text-base font-medium">{title}</h2>
          <p className="mt-0.5 text-muted-foreground">{text}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:w-full">
          <div className="relative w-44 max-sm:grow">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label={`${t.search}: ${title}`}
              placeholder={t.search}
              className="h-10 border-transparent bg-panel pl-9 focus-visible:border-transparent focus-visible:ring-foreground/15"
              onChange={(event) => table.setGlobalFilter(event.target.value)}
            />
          </div>
          {filter && (
            <Select
              value={(group?.getFilterValue() as string) ?? ALL}
              onValueChange={(value) =>
                group?.setFilterValue(value === ALL ? undefined : value)
              }
            >
              <SelectTrigger
                aria-label={filter}
                className="border-transparent bg-panel px-3 hover:bg-muted data-[size=default]:h-10"
              >
                <span className="font-medium">{filter}</span>
                <span className="text-muted-foreground">
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent position="popper" align="end">
                <SelectItem value={ALL}>{t.all}</SelectItem>
                {groups.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {withColumnMenu && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-10 bg-panel bg-clip-border px-3"
                >
                  {t.columns}
                  <ChevronDown aria-hidden className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                {table
                  .getAllColumns()
                  .filter((column) => column.getCanHide() && column !== group)
                  .map((column) => (
                    <DropdownMenuCheckboxItem
                      key={column.id}
                      checked={column.getIsVisible()}
                      onCheckedChange={(checked) =>
                        column.toggleVisibility(checked)
                      }
                    >
                      {column.columnDef.header as string}
                    </DropdownMenuCheckboxItem>
                  ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {add}
        </div>
      </div>

      {/* The text of the table lines up with the rest of the card. */}
      <div className="-mx-2">
        <Table className={TABLE}>
          <TableHeader>
            {table.getHeaderGroups().map((headers) => (
              <TableRow key={headers.id}>
                {headers.headers.map(({ id, column }) => {
                  const sorted = column.getIsSorted();
                  const Icon = sorted ? SORT[sorted].icon : ChevronsUpDown;
                  return (
                    <TableHead
                      key={id}
                      aria-sort={sorted ? SORT[sorted].aria : undefined}
                    >
                      <button
                        type="button"
                        onClick={column.getToggleSortingHandler()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-md outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      >
                        {column.columnDef.header as string}
                        <Icon aria-hidden className="size-3.5" />
                      </button>
                    </TableHead>
                  );
                })}
                {withActions && (
                  <TableHead>
                    <span className="sr-only">{t.actions}</span>
                  </TableHead>
                )}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={
                    table.getVisibleLeafColumns().length + Number(withActions)
                  }
                  className="h-24 text-center"
                >
                  {rows.length === 0 ? empty : t.noResults}
                </TableCell>
              </TableRow>
            )}
            {table.getRowModel().rows.map((row) => (
              <ExpandableRow
                key={row.id}
                name={row.original.name}
                label={t.details}
                details={row.original.details}
              >
                {/* The first one is the name. */}
                {row
                  .getVisibleCells()
                  .slice(1)
                  .map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </TableCell>
                  ))}
                {withActions && (
                  <TableCell className="text-right">
                    {row.original.actions}
                  </TableCell>
                )}
              </ExpandableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {!limit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            className="h-10 bg-panel bg-clip-border px-3"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            {t.previous}
          </Button>
          <Button
            variant="ghost"
            className="h-10 bg-panel bg-clip-border px-3"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            {t.next}
          </Button>
          <p className="mr-auto ml-2">
            {t.pageOf
              .replace("{current}", String(pageIndex + 1))
              .replace("{total}", String(Math.max(table.getPageCount(), 1)))}
          </p>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => table.setPageSize(Number(value))}
          >
            <SelectTrigger
              aria-label={t.rowsPerPage}
              className="border-transparent bg-panel px-3 hover:bg-muted max-sm:hidden data-[size=default]:h-10"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top">
              {[10, 20, 50].map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {t.perPage.replace("{count}", String(size))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </Card>
  );
}
