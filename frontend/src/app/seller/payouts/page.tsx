import { SellerPayoutMethodForm } from "@/features/seller/seller-payout-method-form";
import type { PayoutDto, SellerDashboardDto, SellerPayoutMethodDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";

export default async function SellerPayoutsPage() {
  const [payouts, dash, payoutMethod] = await Promise.all([
    serverApiFetch<PayoutDto[]>("/api/v1/seller/payouts"),
    serverApiFetch<SellerDashboardDto>("/api/v1/seller/dashboard"),
    serverApiFetch<SellerPayoutMethodDto>("/api/v1/seller/payout-method"),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("seller.payoutsTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("seller.payoutsSubtitle")}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase text-[var(--charcoal)]/65">
            Estimated Net Earnings
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--charcoal)]">
            {etb(dash.estimatedNetEarningsMinor)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase text-[var(--charcoal)]/65">
            Total Paid Out
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--green-strong)]">
            {etb(dash.paidPayoutsMinor)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
          <p className="text-xs font-semibold uppercase text-[var(--charcoal)]/65">
            Available Balance
          </p>
          <p className="mt-2 text-2xl font-bold text-[var(--charcoal)]">
            {etb(dash.availableBalanceMinor)}
          </p>
        </div>
      </div>

      <SellerPayoutMethodForm initialMethod={payoutMethod} />

      {payouts.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-8 text-center">
          <p className="text-sm text-[var(--charcoal)]/75">{t("seller.payoutsEmpty")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {payouts.map((p) => (
            <article
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-5"
            >
              <div>
                <p className="text-lg font-bold text-[var(--charcoal)]">{etb(p.amountMinor)}</p>
                <p className="text-xs text-[var(--charcoal)]/75">
                  Method: {p.method ?? "Manual"}
                  {p.reference ? ` · Ref: ${p.reference}` : ""}
                </p>
                <p className="mt-1 text-xs text-[var(--charcoal)]/65">
                  Created {formatEatDateTime(new Date(p.createdAt))} EAT
                  {p.paidAt ? ` · Paid ${formatEatDateTime(new Date(p.paidAt))} EAT` : ""}
                </p>
              </div>
              <span className="rounded-full bg-[var(--sand)] px-3 py-1 text-xs font-bold text-[var(--charcoal)]">
                {p.status}
              </span>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
