"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Landmark,
  Receipt,
  ShieldAlert,
  Wallet,
} from "lucide-react";

import { Badge, Meter } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { AdminAnalyticsCharts } from "@/features/admin/admin-operations-visuals";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AdminAnomalyReportDto,
  AdminReportsDto,
  AdminSellerDto,
  AdminSellerListDto,
  PayoutDto,
  PayoutStatus,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb, parseEtbToMinor } from "@/lib/money";
import { cn } from "@/lib/utils";

type PayoutTab = "ALL" | PayoutStatus;

function tryParseEtbMinor(raw: string): number | null {
  if (!raw.trim()) return null;
  try {
    return parseEtbToMinor(raw);
  } catch {
    return null;
  }
}

function payoutBadgeTone(status: PayoutStatus): "warning" | "success" | "danger" {
  switch (status) {
    case "PAID":
      return "success";
    case "PENDING":
      return "warning";
    case "CANCELLED":
      return "danger";
  }
}

export function AdminReportsAndPayouts({
  mode = "combined",
}: {
  mode?: "combined" | "reports" | "payouts";
} = {}) {
  const [reports, setReports] = useState<AdminReportsDto | null>(null);
  const [anomalies, setAnomalies] = useState<AdminAnomalyReportDto | null>(null);
  const [payouts, setPayouts] = useState<PayoutDto[]>([]);
  const [sellers, setSellers] = useState<AdminSellerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Payout desk filter & creation state
  const [payoutTab, setPayoutTab] = useState<PayoutTab>("ALL");
  const [sellerId, setSellerId] = useState("");
  const [amountEtb, setAmountEtb] = useState("");
  const [method, setMethod] = useState("CBE Bank Transfer");
  const [reference, setReference] = useState("");
  const [markPaid, setMarkPaid] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [repData, payData, selData, anomData] = await Promise.all([
        apiFetch<AdminReportsDto>("/api/v1/admin/reports"),
        apiFetch<PayoutDto[]>("/api/v1/admin/payouts"),
        apiFetch<AdminSellerListDto>("/api/v1/admin/sellers?status=APPROVED&limit=100"),
        apiFetch<AdminAnomalyReportDto>("/api/v1/admin/reports/anomalies"),
      ]);
      setReports(repData);
      setPayouts(payData);
      setSellers(selData.items);
      setAnomalies(anomData);
      const firstSeller = selData.items[0];
      if (firstSeller) {
        setSellerId((prev) => prev || firstSeller.id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreatePayout(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = tryParseEtbMinor(amountEtb);
    if (!sellerId || amountMinor === null || amountMinor <= 0) {
      setError("Select an approved seller and enter a valid positive ETB amount.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch("/api/v1/admin/payouts", {
        method: "POST",
        body: JSON.stringify({
          sellerId,
          amountMinor,
          method: method.trim() || "Manual Transfer",
          reference: reference.trim() || null,
          markPaid,
        }),
      });
      setAmountEtb("");
      setReference("");
      showActionToast({
        dedupeKey: "admin-payout",
        title: markPaid ? "Payout recorded & marked paid!" : "Payout voucher created",
        message: `${selectedSeller?.shopName ?? "Artisan"} settlement updated.`,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create payout.");
    } finally {
      setSubmitting(false);
    }
  }

  async function markPayoutStatus(payoutId: string, status: "PAID" | "CANCELLED") {
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/admin/payouts/${payoutId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      showActionToast({
        dedupeKey: `admin-payout-${payoutId}`,
        title: status === "PAID" ? "Payout marked paid!" : "Payout cancelled",
        tone: status === "CANCELLED" ? "info" : "success",
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update payout.");
    } finally {
      setSubmitting(false);
    }
  }

  const payoutStats = useMemo(() => {
    const counts: Record<PayoutTab, number> = {
      ALL: payouts.length,
      PENDING: 0,
      PAID: 0,
      CANCELLED: 0,
    };
    let pendingMinor = 0;
    let paidMinor = 0;
    for (const p of payouts) {
      counts[p.status] += 1;
      if (p.status === "PENDING") pendingMinor += p.amountMinor;
      if (p.status === "PAID") paidMinor += p.amountMinor;
    }
    return { counts, pendingMinor, paidMinor };
  }, [payouts]);

  const filteredPayouts = useMemo(
    () => (payoutTab === "ALL" ? payouts : payouts.filter((p) => p.status === payoutTab)),
    [payouts, payoutTab]
  );

  const selectedSeller = sellers.find((s) => s.id === sellerId) ?? null;
  const draftAmountMinor = tryParseEtbMinor(amountEtb);

  if (loading) {
    return (
      <div className="space-y-5" aria-busy="true">
        <p className="text-sm text-[var(--charcoal)]/70">{t("common.loading")}</p>
        <div className="h-36 animate-pulse rounded-2xl bg-[var(--sand)]" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]" />
          <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]" />
        </div>
      </div>
    );
  }

  const grossMinor = reports?.grossPaidMerchandiseMinor ?? 0;
  const deliveryMinor = reports?.deliveryFeesCollectedMinor ?? 0;
  const refundsMinor = reports?.processedRefundsMinor ?? 0;
  const netMinor = reports?.netDeliveredMerchandiseMinor ?? 0;
  const feesMinor = reports?.platformFeesEarnedMinor ?? 0;
  const payoutsPaidMinor = reports?.payoutsPaidMinor ?? 0;
  const estimatedPayableMinor = Math.max(0, netMinor - feesMinor - payoutsPaidMinor);

  const deliveredRatio = grossMinor > 0 ? Math.min(1, Math.max(0, netMinor / grossMinor)) : 0;
  const payoutCoverage =
    netMinor - feesMinor > 0 ? Math.min(1, Math.max(0, payoutsPaidMinor / (netMinor - feesMinor))) : 0;

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadData()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {reports && mode !== "payouts" && (
        <>
          {/* 1. Executive Treasury & ETB Waterfall Window */}
          <section
            aria-label="Treasury waterfall"
            className="enku-admin-window enku-stage enku-admin-stage"
          >
            <div className="enku-admin-window__chrome">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[var(--charcoal)]">
                  Treasury Waterfall · Authoritative ETB Reconciliation
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{reports.approvedSellersCount} approved studios</Badge>
                <Badge tone="success">{reports.publishedProductsCount} live listings</Badge>
              </div>
            </div>

            <div className="enku-admin-bento rounded-none border-0 sm:grid-cols-2 xl:grid-cols-4">
              <div className="enku-admin-bento__cell">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  <span>1. Gross Paid GMV</span>
                  <Banknote className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
                  {etb(grossMinor)}
                </p>
                <p className="mt-1.5 text-xs text-[var(--muted)] tabular-nums">
                  + {etb(deliveryMinor)} delivery fees collected
                </p>
              </div>

              <div className="enku-admin-bento__cell">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  <span>2. Net Delivered</span>
                  <CheckCircle2 className="h-4 w-4 text-[var(--green-strong)]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
                  {etb(netMinor)}
                </p>
                <p className="mt-1.5 text-xs text-[var(--danger)] tabular-nums">
                  − {etb(refundsMinor)} refunds deducted
                </p>
              </div>

              <div className="enku-admin-bento__cell enku-admin-bento__cell--tint">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                  <span>3. Artisan Settlements</span>
                  <Wallet className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-[var(--forest)] tabular-nums">
                  {etb(payoutsPaidMinor)}
                </p>
                <p className="mt-1.5 text-xs text-[var(--muted)] tabular-nums">
                  Remaining net pool: {etb(estimatedPayableMinor)}
                </p>
              </div>

              <div className="enku-admin-bento__cell enku-admin-bento__cell--forest">
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-white/75">
                  <span>4. Platform Commission</span>
                  <ArrowUpRight className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
                </div>
                <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
                  {etb(feesMinor)}
                </p>
                <p className="mt-1.5 text-xs text-white/75 tabular-nums">
                  Delivered yield: {Math.round(deliveredRatio * 100)}% of paid GMV
                </p>
              </div>
            </div>

            <div className="grid gap-4 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/70 px-5 py-3.5 md:grid-cols-2">
              <div className="flex items-center gap-3 text-xs">
                <span className="shrink-0 font-semibold text-[var(--charcoal)]">
                  Delivered Conversion
                </span>
                <Meter value={deliveredRatio} tone="accent" className="h-2 flex-1" />
                <span className="shrink-0 font-bold text-[var(--forest)] tabular-nums">
                  {Math.round(deliveredRatio * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="shrink-0 font-semibold text-[var(--charcoal)]">
                  Artisan Payout Coverage
                </span>
                <Meter value={payoutCoverage} tone="success" className="h-2 flex-1" />
                <span className="shrink-0 font-bold text-[var(--green-strong)] tabular-nums">
                  {Math.round(payoutCoverage * 100)}%
                </span>
              </div>
            </div>
          </section>

          {/* 2. Interactive Lifecycle & Category Share Analytics */}
          <AdminAnalyticsCharts reports={reports} />
        </>
      )}

      {reports && mode === "payouts" && (
        <section
          aria-label="Payable settlement summary"
          className="enku-admin-window enku-stage enku-admin-stage"
        >
          <div className="enku-admin-bento rounded-none border-0 sm:grid-cols-2 lg:grid-cols-4">
            <div className="enku-admin-bento__cell">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Net Delivered Merchandise
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-[var(--charcoal)] tabular-nums">
                {etb(netMinor)}
              </p>
            </div>
            <div className="enku-admin-bento__cell">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Platform Commission
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-[var(--charcoal)] tabular-nums">
                {etb(feesMinor)}
              </p>
            </div>
            <div className="enku-admin-bento__cell enku-admin-bento__cell--tint">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Settled Payouts (Paid)
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-[var(--green-strong)] tabular-nums">
                {etb(payoutsPaidMinor)}
              </p>
            </div>
            <div className="enku-admin-bento__cell enku-admin-bento__cell--forest">
              <p className="text-xs font-semibold uppercase tracking-wide text-white/75">
                Estimated Payable Pool
              </p>
              <p className="mt-1.5 font-display text-xl font-bold text-white tabular-nums">
                {etb(estimatedPayableMinor)}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 3. Settlement Workbench: Left Receipt Voucher + Right Ledger & Integrity */}
      {mode !== "reports" && (
      <div className="grid items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Left: Receipt-style Payout Slip */}
        <section
          aria-label="Issue seller payout slip"
          className="enku-admin-window enku-stage enku-admin-stage lg:sticky lg:top-20"
        >
          <div className="enku-admin-window__chrome">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                Issue Payout Voucher
              </h2>
            </div>
            <Badge tone="accent">Manual ETB</Badge>
          </div>

          <form onSubmit={(e) => void handleCreatePayout(e)} className="space-y-4 p-5">
            <div>
              <label
                htmlFor="payout-seller"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                Approved Artisan Shop
              </label>
              <select
                id="payout-seller"
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              >
                {sellers.length === 0 ? (
                  <option value="">No approved sellers</option>
                ) : (
                  sellers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shopName} ({s.city})
                    </option>
                  ))
                )}
              </select>
              {(() => {
                const chosen = sellers.find((s) => s.id === sellerId);
                const accounts = chosen?.payoutAccountsSummary ?? [];
                if (!chosen) return null;
                return (
                  <div className="mt-2 rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/75 p-2.5 text-xs">
                    {accounts.length === 0 ? (
                      <p className="text-[var(--muted)]">
                        No payout destination configured yet by {chosen.shopName}.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        <p className="font-semibold text-[var(--forest)]">
                          Seller payout destinations:
                        </p>
                        {accounts.map((acct) => (
                          <p key={acct.id} className="text-[var(--charcoal)]">
                            {acct.bankOrProvider} ({acct.method}) · {acct.accountName} ·{" "}
                            <span className="font-mono">{acct.maskedAccountNumber}</span>
                            {acct.isDefault ? " [Default]" : ""}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div>
              <label
                htmlFor="payout-amount"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                Amount (ETB)
              </label>
              <input
                id="payout-amount"
                type="text"
                inputMode="decimal"
                required
                value={amountEtb}
                onChange={(e) => setAmountEtb(e.target.value)}
                placeholder="e.g. 1250"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 font-mono text-sm font-semibold text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              />
            </div>

            <div>
              <label
                htmlFor="payout-method"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                Settlement Channel
              </label>
              <input
                id="payout-method"
                type="text"
                required
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              />
            </div>

            <div>
              <label
                htmlFor="payout-ref"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                Bank / Telebirr Reference (optional)
              </label>
              <input
                id="payout-ref"
                type="text"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. CBE-TX-99102"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 font-mono text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              />
            </div>

            {/* Live Voucher Preview */}
            <div className="rounded-xl border border-dashed border-[var(--sand-dark)] bg-[var(--offwhite)] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2 text-[var(--muted)]">
                <span>Recipient studio</span>
                <span className="truncate font-semibold text-[var(--charcoal)]">
                  {selectedSeller ? selectedSeller.shopName : "—"}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[var(--muted)]">
                <span>Transfer total</span>
                <span className="font-mono text-sm font-bold text-[var(--forest)] tabular-nums">
                  {draftAmountMinor && draftAmountMinor > 0 ? etb(draftAmountMinor) : "ETB 0"}
                </span>
              </div>
            </div>

            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/60 px-3.5 text-xs font-medium text-[var(--charcoal)]">
              <input
                type="checkbox"
                checked={markPaid}
                onChange={(e) => setMarkPaid(e.target.checked)}
                className="h-4 w-4 accent-[var(--forest)]"
              />
              Mark as PAID immediately upon recording
            </label>

            <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
              {submitting ? "Saving voucher..." : "Record Seller Payout"}
            </Button>
          </form>
        </section>

        {/* Right: Ledger History + Ranking Integrity Watch */}
        <div className="min-w-0 space-y-6">
          {/* Payout Ledger Window */}
          <section className="enku-admin-window enku-stage enku-admin-stage">
            <div className="enku-admin-window__chrome">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                  Artisan Payout Ledger
                </h2>
                <Badge tone="neutral">{payouts.length} entries</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums">
                <span className="text-[var(--muted)]">
                  Pending: <strong className="text-[var(--charcoal)]">{etb(payoutStats.pendingMinor)}</strong>
                </span>
                <span className="text-[var(--muted)]">·</span>
                <span className="text-[var(--green-strong)]">
                  Paid: <strong>{etb(payoutStats.paidMinor)}</strong>
                </span>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--sand-dark)] bg-[var(--offwhite)]/55 px-4 py-3">
              {(["ALL", "PENDING", "PAID", "CANCELLED"] as const).map((tab) => {
                const active = payoutTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setPayoutTab(tab)}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors",
                      active
                        ? "bg-[var(--forest)] text-white shadow-xs"
                        : "bg-white text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)] hover:bg-[var(--sand)]"
                    )}
                  >
                    <span>{tab === "ALL" ? "All vouchers" : tab}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums",
                        active ? "bg-white/20 text-white" : "bg-[var(--sand)] text-[var(--muted)]"
                      )}
                    >
                      {payoutStats.counts[tab]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-5">
              {filteredPayouts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--sand-dark)] bg-[var(--offwhite)]/60 p-8 text-center text-sm text-[var(--muted)]">
                  {payouts.length === 0
                    ? "No payouts recorded yet. Use the voucher form to settle an approved studio."
                    : `No ${payoutTab.toLowerCase()} payout vouchers match this filter.`}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredPayouts.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col gap-3 rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/45 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-[var(--charcoal)]">
                            {p.sellerShopName}
                          </p>
                          <Badge tone={payoutBadgeTone(p.status)}>{p.status}</Badge>
                        </div>
                        <p className="text-xs text-[var(--muted)] tabular-nums">
                          <span>{p.method ?? "Manual"}</span>
                          {p.reference ? (
                            <span className="ml-2 rounded bg-[var(--sand)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--charcoal)]">
                              {p.reference}
                            </span>
                          ) : null}
                          <span className="ml-2">
                            {formatEatDateTime(new Date(p.createdAt))} EAT
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                        <span className="font-display text-base font-bold text-[var(--forest)] tabular-nums">
                          {etb(p.amountMinor)}
                        </span>
                        {p.status === "PENDING" && (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={submitting}
                              onClick={() => void markPayoutStatus(p.id, "PAID")}
                            >
                              Mark Paid
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={submitting}
                              onClick={() => void markPayoutStatus(p.id, "CANCELLED")}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Ranking Integrity & Anomaly Watch */}
          {anomalies && mode !== "payouts" && (
            <section className="enku-admin-window enku-stage enku-admin-stage">
              <div className="enku-admin-window__chrome">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                  <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                    {t("admin.anomaliesHeading")}
                  </h2>
                </div>
                <Badge tone={anomalies.items.length === 0 ? "success" : "warning"}>
                  {anomalies.items.length === 0
                    ? "Clean"
                    : `${anomalies.items.length} flagged`}
                </Badge>
              </div>
              <div className="p-4 sm:p-5">
                {anomalies.items.length === 0 ? (
                  <div className="flex items-center gap-2 text-sm text-[var(--green-strong)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>{t("admin.anomaliesEmpty")}</p>
                  </div>
                ) : (
                  <ul className="space-y-2.5 text-sm">
                    {anomalies.items.map((anom, idx) => (
                      <li
                        key={`${anom.sellerId}-${anom.kind}-${idx}`}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--gold)]/70 bg-[var(--gold)]/15 p-3.5 text-[var(--charcoal)]"
                      >
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--charcoal)]"
                            aria-hidden="true"
                          />
                          <div>
                            <p className="font-semibold">{anom.shopName}</p>
                            <p className="text-xs text-[var(--charcoal)]/85">{anom.detail}</p>
                          </div>
                        </div>
                        <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[var(--charcoal)]">
                          {anom.kind}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
      )}

      {mode === "reports" && anomalies && (
        <section className="enku-admin-window enku-stage enku-admin-stage">
          <div className="enku-admin-window__chrome">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                {t("admin.anomaliesHeading")}
              </h2>
            </div>
            <Badge tone={anomalies.items.length === 0 ? "success" : "warning"}>
              {anomalies.items.length === 0 ? "Clean" : `${anomalies.items.length} flagged`}
            </Badge>
          </div>
          <div className="p-4 sm:p-5">
            {anomalies.items.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-[var(--green-strong)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{t("admin.anomaliesEmpty")}</p>
              </div>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {anomalies.items.map((anom, idx) => (
                  <li
                    key={`${anom.sellerId}-${anom.kind}-${idx}`}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[var(--gold)]/70 bg-[var(--gold)]/15 p-3.5 text-[var(--charcoal)]"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--charcoal)]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold">{anom.shopName}</p>
                        <p className="text-xs text-[var(--charcoal)]/85">{anom.detail}</p>
                      </div>
                    </div>
                    <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase text-[var(--charcoal)]">
                      {anom.kind}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
