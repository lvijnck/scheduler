"use client";

import { LogOut } from "lucide-react";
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
          size="icon"
          className="size-10 rounded-lg"
          disabled={pending}
          aria-label={`${t.account}: ${email}`}
        >
          <Avatar className="size-10 rounded-lg after:hidden">
            <AvatarFallback className="rounded-lg bg-raised text-foreground uppercase">
              {email.slice(0, 2)}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        <DropdownMenuLabel>{email}</DropdownMenuLabel>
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
