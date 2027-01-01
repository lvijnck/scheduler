import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { lang } from "next/root-params";
import { Suspense } from "react";
import { ResponseError } from "@/api/generated";
import { asVisitor, paymentsApi, tenantsApi } from "@/lib/api";
import { COLORS } from "@/lib/colors";
import { getDictionary } from "@/lib/dictionary";

type Props = PageProps<"/[lang]/[tenantId]/book/paid/[paymentId]">;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getDictionary()).title };
}

/** Where Mollie sends the guest back to, whether they paid or not. */
export default function PaidPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="min-h-svh" aria-busy="true" />}>
      <Payment params={params} />
    </Suspense>
  );
}

async function Payment({ params }: Pick<Props, "params">) {
  const { tenantId, paymentId } = await params;
  const t = await getDictionary();
  const saved = (await cookies()).get("color")?.value;
  const [tenant, outcome] = await Promise.all([
    tenantsApi.getTenant({ tenantId }),
    check(tenantId, paymentId),
  ]).catch((error) => {
    // 422: not a valid id
    if (
      error instanceof ResponseError &&
      [404, 422].includes(error.response.status)
    )
      notFound();
    throw error;
  });

  const format = (options: Intl.DateTimeFormatOptions) =>
    outcome?.startsAt.toLocaleString(t.locale, {
      timeZone: outcome.timezone,
      ...options,
    }) ?? "";
  const messages = {
    booked: {
      title: t.bookedTitle.replace("{day}", format({ weekday: "long" })),
      text: t.booked,
    },
    waiting: { title: t.paid.waitingTitle, text: t.paid.waiting },
    late: {
      title: t.paid.lateTitle,
      text: t.paid.late.replace("{business}", tenant.name),
    },
    failed: { title: t.paid.failedTitle, text: t.paid.failed },
  };
  const state = !outcome
    ? "waiting"
    : outcome.bookingStatus === "confirmed"
      ? "booked"
      : outcome.paymentStatus === "paid"
        ? "late"
        : ["open", "pending"].includes(outcome.paymentStatus)
          ? "waiting"
          : "failed";
  return (
    <div
      data-color={COLORS.find((color) => color === saved) ?? tenant.theme}
      className="flex min-h-svh flex-col items-center gap-3 bg-background p-3 text-foreground lg:justify-center"
    >
      {/* Mollie usually knows within seconds. The API allows 600 checks per hour. */}
      {state === "waiting" && <meta httpEquiv="refresh" content="10" />}
      <p className="max-w-full truncate text-xl leading-8 font-medium tracking-[-0.03em]">
        {tenant.name}
      </p>
      <main className="grid w-full max-w-md gap-6 rounded-lg bg-panel px-5 py-6 lg:p-8">
        <div role="status">
          <h1 className="text-2xl font-medium tracking-[-0.03em]">
            {messages[state].title}
          </h1>
          <p className="mt-2">{messages[state].text}</p>
        </div>
        {outcome && (
          <p className="rounded-lg bg-raised px-3.5 py-2.5 font-medium">
            {t.paid.date
              .replace("{day}", format({ dateStyle: "full" }))
              .replace("{time}", format({ timeStyle: "short" }))}
          </p>
        )}
        {/* Not a Link: leaving has to stop the refresh. */}
        {state !== "booked" && (
          <a
            href={`/${await lang()}/${tenantId}/book`}
            className="font-medium underline decoration-[1.5px] underline-offset-[7px]"
          >
            {t.paid.again}
          </a>
        )}
      </main>
    </div>
  );
}

/** What happened to the payment, or nothing if we cannot ask Mollie now. */
async function check(tenantId: string, paymentId: string) {
  try {
    return await paymentsApi.postPaymentCheck(
      { tenantId, paymentId },
      asVisitor(await headers()),
    );
  } catch (error) {
    if (
      error instanceof ResponseError &&
      [429, 503].includes(error.response.status)
    )
      return undefined;
    throw error;
  }
}
