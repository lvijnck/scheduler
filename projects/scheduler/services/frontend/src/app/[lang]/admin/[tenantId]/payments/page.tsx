import { lang } from "next/root-params";
import {
  type Configuration,
  PaymentConnectionsApi,
  PaymentsApi,
  ResponseError,
  TenantsApi,
} from "@/api/generated";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getCompanyAdmin } from "@/lib/admin";
import { type Dictionary, getDictionary } from "@/lib/dictionary";
import type { Language } from "@/lib/languages";
import { ActionButton } from "./action-button";
import { chooseProfile, checkAgain, connect, disconnect } from "./actions";

// See ../../page.tsx.
export const instant = false;

export default async function PaymentsPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/[tenantId]/payments">) {
  const { tenantId } = await params;
  const { api } = await getCompanyAdmin(tenantId);
  const { admin: t, locale } = await getDictionary();
  // shortcut: the newest 100. Add pages when a company needs to look further back.
  const payments = await new PaymentsApi(api).listPayments({
    tenantId,
    sort: "-created_at",
    size: 100,
  });
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8 rounded-xl bg-muted/50 p-4 md:p-10">
      <h1>{t.payments}</h1>
      {(await searchParams).error !== undefined && (
        <p role="alert">{t.connectFailed}</p>
      )}
      <Connection api={api} tenantId={tenantId} t={t} />
      {payments.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.noPayments}</p>
      ) : (
        <section className="grid gap-4 text-sm">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.date}</TableHead>
                <TableHead>{t.paymentNumber}</TableHead>
                <TableHead>{t.amount}</TableHead>
                <TableHead>{t.status}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.items.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>
                    {payment.createdAt.toLocaleString(locale, {
                      // shortcut: one timezone for all, as both languages are for Belgium and the Netherlands.
                      timeZone: "Europe/Brussels",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </TableCell>
                  <TableCell>{payment.providerPaymentId}</TableCell>
                  <TableCell>
                    {(payment.amountCents / 100).toLocaleString(locale, {
                      style: "currency",
                      currency: "EUR",
                    })}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={payment.lostBooking ? "default" : "secondary"}
                    >
                      {payment.lostBooking
                        ? t.lostBooking
                        : t.paymentStatuses[payment.paymentStatus]}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {payments.items.some((payment) => payment.lostBooking) && (
            <p className="text-muted-foreground">{t.lostText}</p>
          )}
        </section>
      )}
    </div>
  );
}

/** The company's Mollie account. Only owners see it. */
async function Connection({
  api,
  tenantId,
  t,
}: {
  api: Configuration;
  tenantId: string;
  t: Dictionary["admin"];
}) {
  const connections = new PaymentConnectionsApi(api);
  const found = await connections
    .listPaymentConnections({ tenantId })
    .catch((error) => {
      if (error instanceof ResponseError && error.response.status === 403)
        return undefined;
      throw error;
    });
  if (!found) return null;

  const connection = found.items[0];
  if (!connection) {
    const language = (await lang()) as Language;
    return (
      <section className="grid max-w-prose justify-items-start gap-4 text-sm">
        <p>{t.paymentsText}</p>
        <form action={connect.bind(null, tenantId, language)}>
          <Button type="submit">{t.connect}</Button>
        </form>
      </section>
    );
  }

  const { canReceivePayments } = await new TenantsApi(api).getTenant({
    tenantId,
  });
  // If Mollie is down, the owner can still see the rest and disconnect.
  const profiles = connection.broken
    ? []
    : await connections
        .getPaymentConnectionProfiles({
          tenantId,
          paymentConnectionId: connection.id,
        })
        .catch((error) => {
          console.error(error);
          return [];
        });
  const ids = [tenantId, connection.id] as const;
  return (
    <section className="grid max-w-prose justify-items-start gap-4 text-sm">
      <div>
        <h2 className="font-medium">
          {t.connectedTo.replace("{account}", connection.accountName)}
        </h2>
        <p>
          {connection.broken
            ? t.broken
            : !connection.profileId
              ? t.chooseProfile
              : canReceivePayments
                ? t.ready
                : t.notReady}
        </p>
      </div>
      {(profiles.length > 1 || !connection.profileId) && (
        <div className="flex flex-wrap gap-2">
          {profiles.map(({ id, name }) => (
            <ActionButton
              key={id}
              action={chooseProfile.bind(null, ...ids, id)}
              failed={t.actionFailed}
              variant={id === connection.profileId ? "default" : "outline"}
              aria-pressed={id === connection.profileId}
            >
              {name}
            </ActionButton>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!connection.broken && connection.profileId && !canReceivePayments && (
          <ActionButton
            action={checkAgain.bind(null, ...ids)}
            failed={t.actionFailed}
          >
            {t.checkAgain}
          </ActionButton>
        )}
        <ActionButton
          action={disconnect.bind(null, ...ids)}
          failed={t.actionFailed}
          question={t.disconnectConfirm}
          variant="outline"
        >
          {t.disconnect}
        </ActionButton>
      </div>
    </section>
  );
}
