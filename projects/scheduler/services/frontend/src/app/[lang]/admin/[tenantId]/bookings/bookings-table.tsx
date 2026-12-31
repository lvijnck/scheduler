"use client";

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
} from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

type Booking = {
  id: string;
  start: string;
  customer: string;
  activity: string;
  location: string;
  guests: number;
  price: string;
  cancelled: boolean;
};
type Props = { t: Dictionary["admin"]; bookings: Booking[] };

const columns = (t: Dictionary["admin"]): ColumnDef<Booking>[] => [
  {
    id: "select",
    enableHiding: false,
    header: ({ table }) => (
      <Checkbox
        className="mx-auto"
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(checked) =>
          table.toggleAllPageRowsSelected(checked === true)
        }
        aria-label={t.selectAll}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        className="mx-auto"
        checked={row.getIsSelected()}
        onCheckedChange={(checked) => row.toggleSelected(checked === true)}
        aria-label={`${t.selectRow}: ${row.original.customer}`}
      />
    ),
  },
  { accessorKey: "customer", header: t.customer, enableHiding: false },
  { accessorKey: "start", header: t.time },
  {
    accessorKey: "activity",
    header: t.activity,
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.activity}</span>
    ),
  },
  { accessorKey: "location", header: t.location },
  { accessorKey: "guests", header: t.guests },
  { accessorKey: "price", header: t.price },
  {
    accessorKey: "cancelled",
    header: t.status,
    cell: ({ row }) => (
      <Badge variant="outline" className="px-1.5 text-muted-foreground">
        {row.original.cancelled ? t.cancelled : t.confirmed}
      </Badge>
    ),
  },
];

export function BookingsTable({ t, bookings }: Props) {
  // eslint-disable-next-line react-hooks/incompatible-library -- we do not use the React Compiler
  const table = useReactTable({
    data: bookings,
    columns: useMemo(() => columns(t), [t]),
    getRowId: ({ id }) => id,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });
  const { pageIndex, pageSize } = table.getState().pagination;
  const pageButtons = [
    {
      name: t.firstPage,
      icon: ChevronsLeft,
      open: table.firstPage,
      enabled: table.getCanPreviousPage(),
    },
    {
      name: t.previousPage,
      icon: ChevronLeft,
      open: table.previousPage,
      enabled: table.getCanPreviousPage(),
    },
    {
      name: t.nextPage,
      icon: ChevronRight,
      open: table.nextPage,
      enabled: table.getCanNextPage(),
    },
    {
      name: t.lastPage,
      icon: ChevronsRight,
      open: table.lastPage,
      enabled: table.getCanNextPage(),
    },
  ];
  return (
    <section className="flex flex-col gap-4">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="self-end">
            <Columns3 aria-hidden />
            {t.columns}
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          {table
            .getAllColumns()
            .filter((column) => column.getCanHide())
            .map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                checked={column.getIsVisible()}
                onCheckedChange={(checked) => column.toggleVisibility(checked)}
              >
                {column.columnDef.header as string}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="overflow-hidden rounded-lg border">
        <Table>
          <TableHeader className="bg-muted">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id}>
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody className="**:data-[slot=table-cell]:first:w-8">
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                data-state={row.getIsSelected() ? "selected" : undefined}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className="h-11">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center gap-8 text-sm">
        <p
          aria-live="polite"
          className="flex-1 text-muted-foreground max-lg:hidden"
        >
          {t.rowsSelected
            .replace(
              "{selected}",
              String(table.getSelectedRowModel().rows.length),
            )
            .replace("{total}", String(bookings.length))}
        </p>
        <div className="flex items-center gap-2 max-lg:hidden">
          <span id="rows-per-page" className="font-medium">
            {t.rowsPerPage}
          </span>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => table.setPageSize(Number(value))}
          >
            <SelectTrigger
              size="sm"
              className="w-20"
              aria-labelledby="rows-per-page"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top">
              {[10, 20, 50].map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="font-medium">
          {t.pageOf
            .replace("{current}", String(pageIndex + 1))
            .replace("{total}", String(table.getPageCount()))}
        </p>
        <div className="flex gap-2 max-lg:ml-auto">
          {pageButtons.map(({ name, icon: Icon, open, enabled }) => (
            <Button
              key={name}
              variant="outline"
              size="icon"
              aria-label={name}
              disabled={!enabled}
              onClick={() => open()}
            >
              <Icon aria-hidden />
            </Button>
          ))}
        </div>
      </div>
    </section>
  );
}
