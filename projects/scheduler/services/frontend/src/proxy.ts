import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { isLanguage } from "@/lib/languages";

export function proxy(request: NextRequest) {
  const [, language, area, page] = request.nextUrl.pathname.split("/");
  if (!isLanguage(language)) return addLanguage(request);
  if (area === "admin" && page !== "login")
    return requireSignIn(request, language);
}

/** Sends links without a language to the first language of the browser that we have. */
function addLanguage(request: NextRequest) {
  const url = request.nextUrl.clone();
  const accepted = request.headers.get("accept-language") ?? "";
  const language = accepted
    .split(",")
    .map((entry) => entry.trim().slice(0, 2).toLowerCase())
    .find(isLanguage);
  url.pathname = `/${language ?? "en"}${url.pathname}`;
  return NextResponse.redirect(url);
}

/** Only checks that somebody is signed in, and renews their session. The API decides what they may see. */
async function requireSignIn(request: NextRequest, language: string) {
  let signedIn = false;
  const checked = await auth((request) => {
    signedIn = request.auth !== null;
  })(request, { params: Promise.resolve({}) });

  const response = signedIn
    ? NextResponse.next()
    : NextResponse.redirect(
        new URL(
          `/${language}/admin/login`,
          process.env.AUTH_URL ?? request.url,
        ),
      );
  // Set this way, Next.js also shows a renewed session to the page that it is about to render.
  const { headers } = checked as Response;
  for (const cookie of new NextResponse(null, { headers }).cookies.getAll())
    response.cookies.set(cookie);
  return response;
}

// Not for Auth.js, Next's own files and other files, such as favicon.ico.
export const config = { matcher: "/((?!api/|_next/|.*\\.).*)" };
