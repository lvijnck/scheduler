import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { PaymentConnectionsApi } from "@/api/generated";
import { getCompanyAdmin } from "@/lib/admin";

/** Mollie sends the owner back here, with a code to connect their account with. */
export async function GET({ nextUrl: { searchParams } }: NextRequest) {
  const jar = await cookies();
  const secret = jar.get("mollie-state")?.value;
  jar.delete("mollie-state");
  // Made by `connect`. The secret proves that this browser asked for it, and not another website.
  const [language, tenantId, answer] = (searchParams.get("state") ?? "").split(
    ".",
  );
  if (!secret || answer !== secret) redirect("/admin" as Route);

  const code = searchParams.get("code");
  let connected = false;
  if (code) {
    const { api } = await getCompanyAdmin(tenantId);
    try {
      await new PaymentConnectionsApi(api).createPaymentConnection({
        tenantId,
        paymentConnectionCreate: { code },
      });
      connected = true;
    } catch (error) {
      console.error(error);
    }
  }
  redirect(
    `/${language}/admin/${tenantId}/payments${connected ? "" : "?error"}` as Route,
  );
}
