import type { NextRequest } from "next/server";
import { ResponseError } from "@/api/generated";
import { asVisitor, paymentsApi } from "@/lib/api";

/** Mollie calls this when a payment changes. We ignore what it sends, and ask it for the status ourselves. */
export async function POST(
  { headers }: NextRequest,
  {
    params,
  }: RouteContext<"/api/tenants/[tenantId]/payments/[paymentId]/webhook">,
) {
  try {
    await paymentsApi.postPaymentCheck(await params, asVisitor(headers));
    return new Response();
  } catch (error) {
    if (!(error instanceof ResponseError)) throw error;
    // Mollie tries again later, unless it gets a 200.
    return new Response(null, { status: error.response.status });
  }
}
