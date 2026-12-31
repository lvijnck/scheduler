"use client";

import { MenuIcon, PhoneIcon } from "lucide-react";
import { useRef } from "react";
import { Cta } from "@/components/cta";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const LINKS = [
  { href: "#diensten", label: "Diensten" },
  { href: "#over", label: "Over ons" },
  { href: "#projecten", label: "Projecten" },
  { href: "#contact", label: "Contact" },
];

export function SiteHeader() {
  const menuButton = useRef<HTMLButtonElement>(null);

  return (
    <header className="wrap absolute inset-x-0 top-0 z-20 flex h-18 items-center gap-7 text-sm font-medium">
      <a
        href="#top"
        className="mr-auto py-3 text-lg font-semibold tracking-tight"
      >
        JJ Dakwerken
      </a>
      <nav aria-label="Hoofdmenu" className="hidden gap-7 md:flex">
        {LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className="py-3 hover:text-primary"
          >
            {link.label}
          </a>
        ))}
      </nav>
      <a
        href="tel:+32473560896"
        className="hidden items-center gap-2 py-3 hover:text-primary lg:flex"
      >
        <PhoneIcon className="size-4" aria-hidden />
        0473 56 08 96
      </a>
      <Cta asChild className="hidden sm:inline-flex">
        <a href="#contact">Offerte aanvragen</a>
      </Cta>
      <Sheet>
        <SheetTrigger asChild>
          <Button
            ref={menuButton}
            variant="outline"
            size="icon"
            className="size-11 md:hidden"
            aria-label="Menu openen"
          >
            <MenuIcon />
          </Button>
        </SheetTrigger>
        <SheetContent
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            // The default focus scrolls back up and cancels the jump to the chosen section.
            event.preventDefault();
            menuButton.current?.focus({ preventScroll: true });
          }}
        >
          <SheetHeader>
            <SheetTitle>JJ Dakwerken</SheetTitle>
            <SheetDescription>Dakwerkers uit Bilzen</SheetDescription>
          </SheetHeader>
          <nav aria-label="Menu" className="flex flex-col px-4">
            {LINKS.map((link) => (
              <SheetClose key={link.href} asChild>
                <a
                  href={link.href}
                  className="border-b py-3 text-base font-medium"
                >
                  {link.label}
                </a>
              </SheetClose>
            ))}
            <a
              href="tel:+32473560896"
              className="border-b py-3 text-base font-medium"
            >
              0473 56 08 96
            </a>
          </nav>
          <SheetClose asChild>
            <Button variant="outline" className="mx-4 h-11">
              Sluiten
            </Button>
          </SheetClose>
        </SheetContent>
      </Sheet>
    </header>
  );
}
