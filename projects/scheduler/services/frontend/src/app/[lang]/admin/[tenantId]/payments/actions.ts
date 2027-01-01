"use server";

import type { Route } from "next";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PaymentConnectionsApi } from "@/api/generated";
import { getCompanyAdmin } from "@/lib/admin";
import type { Language } from "@/lib/languages";

// For refunds we only ask permission, so that nobody has to connect again when we add them.
const SCOPES = [
  "payments.read",
  "payments.write",
  "refunds.read",
  "refunds.write",
  "profiles.read",
  "organizations.read",
  "onboarding.read",
];

/** Sends the owner to Mollie, which sends them back to admin/mollie. */
export async function connect(tenantId: string, language: Language) {
  await getCompanyAdmin(tenantId);
  const secret = crypto.randomUUID();
  (await cookies()).set("mollie-state", secret, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.AUTH_URL?.startsWith("https:"),
    maxAge: 60 * 60,
  });
  const query = new URLSearchParams({
    client_id: process.env.MOLLIE_CLIENT_ID!,
    redirect_uri: `${process.env.AUTH_URL}/admin/mollie`,
    response_type: "code",
    approval_prompt: "force",
    scope: SCOPES.join(" "),
    state: [language, tenantId, secret].join("."),
  });
  const url =
    process.env.MOLLIE_AUTHORIZE_URL ||
    "https://my.mollie.com/oauth2/authorize";
  redirect(`${url}?${query}` as Route);
}

export const chooseProfile = async (
  tenantId: string,
  paymentConnectionId: string,
  profileId: string,
) =>
  change(tenantId, (api) =>
    api.updatePaymentConnection({
      tenantId,
      paymentConnectionId,
      paymentConnectionUpdate: { profileId },
    }),
  );

export const checkAgain = async (
  tenantId: string,
  paymentConnectionId: string,
) =>
  change(tenantId, (api) =>
    api.postPaymentConnectionRefresh({ tenantId, paymentConnectionId }),
  );

export const disconnect = async (
  tenantId: string,
  paymentConnectionId: string,
) =>
  change(tenantId, (api) =>
    api.deletePaymentConnection({ tenantId, paymentConnectionId }),
  );

/** Returns whether it failed. */
async function change(
  tenantId: string,
  call: (api: PaymentConnectionsApi) => Promise<unknown>,
) {
  const { api } = await getCompanyAdmin(tenantId);
  try {
    await call(new PaymentConnectionsApi(api));
  } catch (error) {
    console.error(error);
    return true;
  }
  refresh();
  return false;
}
