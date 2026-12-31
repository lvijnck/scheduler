"use server";

import { signIn, signOut } from "@/auth";
import type { Language } from "@/lib/languages";

export async function logIn(language: Language) {
  await signIn("keycloak", { redirectTo: `/${language}/admin` });
}

export async function logOut(language: Language) {
  await signOut({ redirectTo: `/${language}/admin/login` });
}
