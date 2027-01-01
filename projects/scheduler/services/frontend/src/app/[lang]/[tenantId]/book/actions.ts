"use server";

import type { Route } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  type BookingRead,
  type BookingUpdate,
  ResponseError,
} from "@/api/generated";
import { asVisitor, bookingsApi, paymentsApi } from "@/lib/api";
import type { Dictionary } from "@/lib/dictionary";

export type Choice = {
  tenantId: string;
  locationId: string;
  activityId: string;
  startsAt: string;
  people: number;
};
type ErrorCode = keyof Dictionary["errors"];
export type Result = {
  status: "new" | "booked" | "refused";
  error?: ErrorCode;
  /** The start that was refused, so that the error disappears for another one. */
  startsAt?: string;
  /** What was typed, because React empties a form after its action. */
  typed?: { name: string; email: string; phone: string };
};

/** Keeps the time free while the guest fills in their details. */
export async function hold(
  choice: Choice,
): Promise<{ heldUntil?: Date | null; error?: ErrorCode }> {
  try {
    return { heldUntil: (await save(choice)).heldUntil };
  } catch (error) {
    return { error: await explain(error) };
  }
}

/** Books what is free, and otherwise sends the guest to the payment page. */
export async function book(
  choice: Choice,
  _previous: Result,
  form: FormData,
): Promise<Result> {
  const text = (field: string) => String(form.get(field) ?? "").trim();
  const typed = {
    name: text("name"),
    email: text("email"),
    phone: text("phone"),
  };
  let checkoutUrl: string;
  try {
    const booking = await save(choice, {
      ...typed,
      phone: typed.phone || null,
    });
    if (booking.status === "confirmed") return { status: "booked" };
    // Somebody who came back from the payment page, goes on with the same payment.
    const payment =
      booking.payments[0] ??
      (await paymentsApi.createPayment(
        {
          tenantId: choice.tenantId,
          paymentCreate: { bookingId: booking.id },
        },
        asVisitor(await headers()),
      ));
    checkoutUrl = payment.checkoutUrl;
  } catch (error) {
    return {
      status: "refused",
      error: await explain(error),
      startsAt: choice.startsAt,
      typed,
    };
  }
  redirect(checkoutUrl as Route);
}

/** Changes the booking that this browser holds, so that guests never block their own time. */
async function save(
  { tenantId, locationId, activityId, startsAt, people }: Choice,
  details?: BookingUpdate,
): Promise<BookingRead> {
  const visitor = asVisitor(await headers());
  const jar = await cookies();
  const where = { tenantId, locationId };
  const choice = { activityId, people, startsAt: new Date(startsAt) };
  const change = (bookingId: string) =>
    bookingsApi.updateBooking(
      { ...where, bookingId, bookingUpdate: { ...choice, ...details } },
      visitor,
    );

  const earlier = jar.get("booking")?.value;
  if (earlier)
    try {
      return await change(earlier);
    } catch (error) {
      // 404: at another location. 410: confirmed or cancelled, or the guest wants something else than they
      // were paying for. All of those need a new booking.
      const gone =
        error instanceof ResponseError &&
        [404, 410].includes(error.response.status);
      if (!gone) throw error;
    }

  const held = await bookingsApi.createBooking(
    { ...where, bookingCreate: choice },
    visitor,
  );
  jar.set("booking", held.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.AUTH_URL?.startsWith("https:"),
    maxAge: 75 * 60, // as long as the API holds a time at most
  });
  return details ? change(held.id) : held;
}

async function explain(error: unknown): Promise<ErrorCode> {
  if (error instanceof ResponseError) {
    const { status } = error.response;
    if (status === 429) return "tooOften";
    if (status === 409) return "full";
    if (status === 503) return "paymentDown";
    if (status === 422) {
      // The booking rules answer with a text, and validation with a list of fields.
      const { detail } = await error.response.json().catch(() => ({}));
      return typeof detail === "string" ? "notPossible" : "details";
    }
  }
  console.error(error);
  return "unknown";
}
