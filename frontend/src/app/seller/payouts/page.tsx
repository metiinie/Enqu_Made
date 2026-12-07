import { Wallet } from "lucide-react";

import { SellerPayoutsWalletStage } from "@/components/stageshow/SellerPayoutsWalletStage";
import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { SellerPayoutMethodForm } from "@/features/seller/seller-payout-method-form";
import { SellerPayoutsHistory } from "@/features/seller/seller-payouts-history";
import type { PayoutDto, SellerDashboardDto, SellerPayoutMethodDto } from "@/lib/auth-types";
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
      {/* StageShow Payouts Wallet Hero */}
      <section className="enku-seller-window enku-stage enku-seller-stage">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2.5">
            <span className="enku-seller-window__dots" aria-hidden="true">
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
              <span className="enku-seller-window__dot" />
            </span>
            <Wallet className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <span className="text-xs font-bold text-[var(--seller-ink)]">
              Payouts &amp; Settlement Wallet · ETB
            </span>
          </div>

          <Badge tone={payoutMethod.configured ? "success" : "warning"}>
            {payoutMethod.configured ? "Account verified" : "Add payout account"}
          </Badge>
        </div>

        <div className="grid items-center gap-6 p-5 sm:p-7 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
                {t("seller.payoutsTitle")}
              </h1>
              <p className="mt-1 text-sm text-[var(--seller-muted-text)]">
                {t("seller.payoutsSubtitle")}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-info)]/18 p-3.5 sm:col-span-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--seller-ink)]">
                  Available Balance
                </p>
                <p className="mt-1 text-2xl font-bold text-[var(--seller-ink)] tabular-nums">
                  {etb(dash.availableBalanceMinor)}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
                  Net Earnings
                </p>
                <p className="mt-1 text-base font-bold text-[var(--seller-ink)] tabular-nums">
                  {etb(dash.estimatedNetEarningsMinor)}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
                  Total Paid Out
                </p>
                <p className="mt-1 text-base font-bold text-[var(--seller-ink)] tabular-nums">
                  {etb(dash.paidPayoutsMinor)}
                </p>
              </div>
            </div>
          </div>

          <SellerPayoutsWalletStage
            availableBalanceMinor={dash.availableBalanceMinor}
            paidPayoutsMinor={dash.paidPayoutsMinor}
            pendingPayoutsMinor={dash.pendingPayoutsMinor}
            estimatedNetEarningsMinor={dash.estimatedNetEarningsMinor}
            payoutMethodConfigured={payoutMethod.configured}
            providerLabel={payoutMethod.bankOrProvider}
            maskedAccount={payoutMethod.maskedAccountNumber}
          />
        </div>
      </section>

      {/* Clean 2-Column Workspace: Payout Account Settings + Settlement Ledger */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SellerPayoutMethodForm initialMethod={payoutMethod} />
        <SellerPayoutsHistory payouts={payouts} />
      </div>
    </div>
  );
}
