import { notFound } from "next/navigation";
import { lang } from "next/root-params";
import type en from "@/dictionaries/en.json";
import { isLanguage, type Language } from "./languages";

export type Dictionary = typeof en;

// The type makes a text that is missing in one language an error.
const dictionaries: Record<Language, () => Promise<Dictionary>> = {
  en: () => import("@/dictionaries/en.json").then((file) => file.default),
  nl: () => import("@/dictionaries/nl.json").then((file) => file.default),
};

/** The texts in the language of the URL. Client Components get them as a prop. */
export async function getDictionary(): Promise<Dictionary> {
  const language = await lang();
  if (!language || !isLanguage(language)) notFound();
  return dictionaries[language]();
}
