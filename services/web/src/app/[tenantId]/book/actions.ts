"use server";

import { headers } from "next/headers";
import { ResponseError } from "@/api/generated";
import { bookingsApi } from "@/lib/api";

export type Choice = {
  tenantId: string;
  locationId: string;
  activityId: string;
  startsAt: string;
  people: number;
};
export type Result = {
  status: "new" | "booked" | "refused";
  message?: string;
  /** The start that was refused, so that the message disappears for another one. */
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
      message: await explain(error),
      startsAt,
      typed,
    };
  }
}

async function explain(error: unknown): Promise<string> {
  if (error instanceof ResponseError) {
    if (error.response.status === 429)
      return "You have tried too often. Please try again in an hour.";
    const { detail } = await error.response.json().catch(() => ({}));
    if (typeof detail === "string" && error.response.status < 500)
      return `${detail}.`;
    if (error.response.status === 422)
      return "Please check your name, email address and phone number.";
  }
  console.error(error);
  return "Something went wrong and nothing was booked. Please try again.";
}
