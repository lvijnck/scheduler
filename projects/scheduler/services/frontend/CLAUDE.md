@AGENTS.md

# Frontend

Next.js (App Router), TypeScript, Tailwind. The reasons are in `adr/frontend/0001-frontend`.

## Server and client

- Components are Server Components. Add `"use client"` only for interaction, and as low in the tree
  as possible.
- Pages load data on the server and pass on only the fields that the client needs.
- Change data with Server Actions. Treat their arguments as untrusted: the API decides what is allowed.
- Do not fetch from the browser, and do not add Route Handlers for our own pages. Auth.js has one of its own.
- `API_URL` and other settings are read on the server only. Never use `NEXT_PUBLIC_` for them.

## API client

- Call the API only through `src/lib/api.ts`, which sets up the generated client. Never write a path or
  `fetch` to the API by hand, and take types from `@/api/generated`.
- `src/api/generated` comes from the API. Do not edit it; run `make client` in `projects/scheduler` after
  the API changes, and commit the result.

## Admin and signing in

- Admin pages are in `src/app/[lang]/admin`. Every page and Server Action there calls `getAdmin()`,
  `getCompanyAdmin(tenantId)` or `getLocationAdmin(tenantId, locationId)` from `src/lib/admin.ts` itself: a layout does
  not run again on every navigation.
- Call the API with the `api` configuration that they return: `new BookingsApi(api)`.
- Auth.js handles signing in, in `src/auth.ts`; `src/proxy.ts` renews the session. Never copy a token to the
  session or to a Client Component, because browsers can read those.

## Look

- Use shadcn components from `src/components/ui`; add one with `npx shadcn@latest add <name>`. Leave those
  files as they come, and style them where they are used.
- In the admin panel, use `AssetTable` to manage something from the API, `Panel` for a card with a title, and
  `SaveForm` for a form. They are in `src/app/[lang]/admin/[tenantId]`.
- Colours come from the variables in `src/app/globals.css`. Never write a colour in a component.

- The visitor chooses the colours (`src/lib/colors.ts`). They are saved in a cookie, so that the server
  can render them at once.

## Languages

- Every page exists in Dutch and English, under `/nl` and `/en`. `src/proxy.ts` adds the language to links
  without one.
- Never write text in a component. Add it to `en.json` and `nl.json` in `src/dictionaries`, and read it with
  `getDictionary()`. Client Components get the texts as a prop.
- Server Actions return a code, not a text. The component looks it up in the dictionary.
- Format dates and times with the `locale` from the dictionary. Names from the API are not translated.

## Tenants

- The tenant comes from the URL (`/[lang]/[tenantId]/...`, or `/[lang]/admin/[tenantId]/...`) and is passed on as an argument.
- Admin pages about one location are in `/[lang]/admin/[tenantId]/[locationId]/...`. The location comes from the URL too.
- Never keep a tenant or location in an environment variable, a cookie, a module variable or a default.
- Cached functions take `tenantId` as an argument, so that it is part of the cache key.

## State

Use the first that fits:

1. **Derive it.** If it follows from props or other state, calculate it while rendering.
2. **Server data** stays on the server: load it in a Server Component. Do not copy it into state.
3. **URL** for what should survive a reload or be shared: location, activity, filters, page.
4. **The form itself** for typed text: uncontrolled inputs, read from `FormData`.
5. **`useActionState`** for the result of a Server Action: pending, errors, success.
6. **`useState`** in the lowest component that needs it, for other interaction.

Do not use `useEffect` to load data or to keep two states equal. Do not add a state library (Redux,
Zustand, TanStack Query) without updating the ADR.

## Code

- Files used by one route live next to it. Move them to `src/components` or `src/lib` when a second
  route needs them.
- Use Tailwind with the theme colours from `globals.css`; no hardcoded colours in components.
- Every input has a label, everything works with a keyboard, and errors are announced.
- Show errors from the API in plain words, next to the form.
- Run `npm run lint` and `npm run build` before you push.
