# ADR 0001: Frontend

|            |                     |
| ---------- | ------------------- |
| **Status** | Proposed            |
| **Date**   | 2026-12-29          |
| **Scope**  | `services/frontend` |

## Summary

The frontend is one Next.js app for all tenants. It loads data on the server, calls the API through a generated client, and keeps as little state in the browser as possible.

The rules that follow from this are in `services/frontend/CLAUDE.md`.

## Decisions

| Topic         | Decision                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------- |
| Framework     | Next.js 16 with the App Router and Cache Components, its default for new apps            |
| Loading data  | In Server Components                                                                     |
| Changing data | Server Actions that call the API                                                         |
| API client    | Generated from the API's OpenAPI description with OpenAPI Generator (`typescript-fetch`) |
| Tenants       | One deployment; the tenant is in the URL                                                 |
| Languages     | Dutch and English, in the URL; one file with texts per language, without a library       |
| State         | URL, forms and local state; no state library                                             |
| Components    | shadcn/ui: copied into the repo, so we can change them                                   |

## Loading and changing data

The browser only talks to the Next.js server, and that calls the API. So the API needs no CORS, its address stays private, and sign-in tokens will never reach JavaScript in the browser.

The API stays the only place with rules and access checks. The frontend may hide what is not possible, but the API decides.

All visitors now reach the API through one server, so the frontend must pass on the visitor's IP address. Otherwise they share one rate limit.

## Tenants

The tenant is in every path, after the language: `/[lang]/[tenantId]/book`. Pages pass it to every API call. Nothing about a tenant is configured or built in, so a new tenant needs no deployment.

| Alternative               | Why not now                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| Subdomain or own domain   | Needs DNS and certificates per tenant. Can be added later by rewriting it to the same paths |
| Deployment per tenant     | More to run and update for every tenant                                                     |
| Tenant in a cookie        | Links cannot be shared, and two tabs can mix up tenants                                     |
| Readable name in the path | Nicer, but the API has no such name yet: the name of a tenant is not unique                 |

## Languages

The language is the first part of the path, as the Next.js documentation recommends. So every page can be linked to and rendered on the server in the right language. Links without a language go to the first language of the browser that we have, and otherwise to English.

The texts are two JSON files, and a text that is missing in one of them does not compile. Reconsider a library such as next-intl when we need plurals or let translators work on the texts.

## State

Most state problems come from keeping the same thing in two places. So each kind has one place:

| Kind                    | Place                          | Example                        |
| ----------------------- | ------------------------------ | ------------------------------ |
| Data from the API       | The server, sent as HTML/props | Activities, locations          |
| Data for a choice       | `useState`, asked per choice   | Days and times to book         |
| What you are looking at | The URL                        | Language, tenant, location     |
| A visitor's preference  | A cookie, read by the server   | Colours                        |
| Text being typed        | The form                       | Name, email                    |
| Result of a change      | `useActionState`               | "Nothing is free at this time" |
| Other interaction       | `useState`, close to its use   | Which step of the form is open |
| Anything that follows   | Nowhere: calculate it          | The end time of a booking      |

**Why no state library?** Redux and Zustand share state between distant components, and TanStack Query keeps a copy of server data in the browser. Our pages need neither. Reconsider when there is a page that updates live or works with much data in the browser, such as a planning board for staff.

## Not included

Signing in, translations, a look per tenant, and browser tests in CI.
