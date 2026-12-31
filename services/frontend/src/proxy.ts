import { NextResponse, type NextRequest } from "next/server";
import { isLanguage } from "@/lib/languages";

/** Sends links without a language to the first language of the browser that we have. */
export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  if (isLanguage(url.pathname.split("/")[1])) return;

  const accepted = request.headers.get("accept-language") ?? "";
  const language = accepted
    .split(",")
    .map((entry) => entry.trim().slice(0, 2).toLowerCase())
    .find(isLanguage);
  url.pathname = `/${language ?? "en"}${url.pathname}`;
  return NextResponse.redirect(url);
}

// Not for Next's own files and other files, such as favicon.ico.
export const config = { matcher: "/((?!_next/|.*\\.).*)" };
