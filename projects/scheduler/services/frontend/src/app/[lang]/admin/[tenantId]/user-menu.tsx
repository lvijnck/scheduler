"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { useTransition } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Dictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";
import { logOut } from "../actions";

type Props = { t: Dictionary["admin"]; language: Language; email: string };

export function UserMenu({ t, language, email }: Props) {
  const [pending, startTransition] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="h-11"
          disabled={pending}
          aria-label={`${t.account}: ${email}`}
        >
          <Avatar>
            <AvatarFallback className="bg-accent text-accent-foreground uppercase">
              {email.slice(0, 1)}
            </AvatarFallback>
          </Avatar>
          <span className="max-w-56 truncate max-sm:hidden">{email}</span>
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        <DropdownMenuLabel className="sm:hidden">{email}</DropdownMenuLabel>
        <DropdownMenuItem
          onSelect={() => startTransition(() => logOut(language))}
        >
          <LogOut aria-hidden />
          {t.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
