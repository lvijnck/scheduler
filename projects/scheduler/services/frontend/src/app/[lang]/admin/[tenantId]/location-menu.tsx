"use client";

import { ChevronDown, MapPin } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import {
  BreadcrumbItem,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Dictionary } from "@/lib/dictionary";

type Props = {
  t: Dictionary["admin"];
  locations: { id: string; name: string }[];
};

/** The location you are looking at, and a menu to open the same page of another one. */
export function LocationMenu({ t, locations }: Props) {
  const { locationId } = useParams<{ locationId?: string }>();
  const pathname = usePathname();
  const location = locations.find(({ id }) => id === locationId);
  if (!location) return null;
  return (
    <>
      <BreadcrumbSeparator className="max-md:hidden" />
      <BreadcrumbItem className="min-w-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="min-w-0 shrink text-sm font-normal"
              aria-label={`${t.chooseLocation}: ${location.name}`}
            >
              <span className="truncate">{location.name}</span>
              <ChevronDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-fit max-w-72">
            <DropdownMenuLabel>{t.locations}</DropdownMenuLabel>
            {locations.map(({ id, name }) => (
              <DropdownMenuItem key={id} asChild className="gap-2 p-2">
                <Link
                  href={pathname.replace(location.id, id) as Route}
                  aria-current={id === location.id ? "true" : undefined}
                  className="aria-[current]:font-medium"
                >
                  <MapPin aria-hidden />
                  <span className="truncate">{name}</span>
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </BreadcrumbItem>
    </>
  );
}
