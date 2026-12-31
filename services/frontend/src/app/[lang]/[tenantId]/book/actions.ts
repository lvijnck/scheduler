"use server";

import { headers } from "next/headers";
import { ResponseError } from "@/api/generated";
import { bookingsApi } from "@/lib/api";
import type { Dictionary } from "@/lib/dictionary";

export type Choice = {
  tenantId: string;
  locationId: string;
  activityId: string;
  startsAt: string;
  people: number;
};
export type Result = {
  status: "new" | "booked" | "refused";
  error?: keyof Dictionary["errors"];
  /** The start that was refused, so that the error disappears for another one. */
  startsAt?: string;
  /** What was typed, because React empties a form after its action. */
  typed?: { name: string; email: string; phone: string };
};

export async function book(
  { tenantId, locationId, activityId, startsAt, people }: Choice,
  _previous: Result,
  form: FormData,
): Promise<Result> {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const typed = {
    name: text("name"),
    email: text("email"),
    phone: text("phone"),
  };
  // The API limits bookings per visitor. The last address is the one our own proxy saw.
  const visitor = (await headers())
    .get("x-forwarded-for")
    ?.split(",")
    .at(-1)
    ?.trim();

  try {
    await bookingsApi.createBooking(
      {
        tenantId,
        locationId,
        bookingCreate: {
          ...typed,
          phone: typed.phone || null,
          activityId,
          people,
          startsAt: new Date(startsAt),
        },
      },
      async ({ init }) => ({
        headers: {
          ...init.headers,
          ...(visitor && { "X-Forwarded-For": visitor }),
        },
      }),
    );
    return { status: "booked" };
  } catch (error) {
    return {
      status: "refused",
      error: await explain(error),
      startsAt,
      typed,
    };
  }
}

async function explain(error: unknown): Promise<Result["error"]> {
  if (error instanceof ResponseError) {
    const { status } = error.response;
    if (status === 429) return "tooOften";
    if (status === 409) return "full";
    if (status === 422) {
      // The booking rules answer with a text, and validation with a list of fields.
      const { detail } = await error.response.json().catch(() => ({}));
      return typeof detail === "string" ? "notPossible" : "details";
    }
  }
  console.error(error);
  return "unknown";
}
