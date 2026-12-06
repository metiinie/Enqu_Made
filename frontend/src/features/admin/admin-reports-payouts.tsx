"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { AdminAnalyticsCharts } from "@/features/admin/admin-operations-visuals";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AdminAnomalyReportDto,
  AdminReportsDto,
  AdminSellerDto,
  AdminSellerListDto,
  PayoutDto,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb, parseEtbToMinor } from "@/lib/money";

export function AdminReportsAndPayouts() {
  const [reports, setReports] = useState<AdminReportsDto | null>(null);
  const [anomalies, setAnomalies] = useState<AdminAnomalyReportDto | null>(null);
  const [payouts, setPayouts] = useState<PayoutDto[]>([]);
  const [sellers, setSellers] = useState<AdminSellerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Payout form state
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
      if (!sellerId && firstSeller) {
        setSellerId(firstSeller.id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load reports.");
    } finally {
      setLoading(false);
    }
  }, [sellerId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreatePayout(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = parseEtbToMinor(amountEtb);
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
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update payout.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <p className="text-sm text-[var(--charcoal)]/70">{t("common.loading")}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-xl bg-[var(--sand)]" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadData()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {reports && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase text-[var(--muted)]">
                Gross Paid Merchandise
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
                {etb(reports.grossPaidMerchandiseMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Delivery fees collected: {etb(reports.deliveryFeesCollectedMinor)}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase text-[var(--muted)]">
                Net Delivered Merchandise
              </p>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
                {etb(reports.netDeliveredMerchandiseMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--danger)]">
                Processed refunds: {etb(reports.processedRefundsMinor)}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--sand-dark)] bg-[var(--forest-deep)] p-5 text-white">
              <p className="text-xs font-semibold uppercase text-white/75">
                Platform Commission Earned
              </p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums">
                {etb(reports.platformFeesEarnedMinor)}
              </p>
              <p className="mt-1 text-xs text-white/75">
                Payouts settled: {etb(reports.payoutsPaidMinor)}
              </p>
            </div>
          </div>

          <AdminAnalyticsCharts reports={reports} />
        </>
      )}

      {anomalies && (
        <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3">
          <h2 className="text-lg font-bold text-[var(--charcoal)]">
            {t("admin.anomaliesHeading")}
          </h2>
          {anomalies.items.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">{t("admin.anomaliesEmpty")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {anomalies.items.map((anom, idx) => (
                <li
                  key={`${anom.sellerId}-${anom.kind}-${idx}`}
                  className="rounded-xl border border-[var(--gold)] bg-[var(--gold)]/20 p-3 text-[var(--charcoal)]"
                >
                  <span className="font-mono text-xs font-bold uppercase">{anom.kind}</span> ·{" "}
                  <strong>{anom.shopName}</strong>: {anom.detail}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Manual Payout Creator & History */}
      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-5">
        <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
          Record Manual Seller Payout
        </h2>
        <form onSubmit={(e) => void handleCreatePayout(e)} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="payout-seller"
              className="block text-xs font-semibold text-[var(--charcoal)]"
            >
              Approved Artisan Shop
            </label>
            <select
              id="payout-seller"
              value={sellerId}
              onChange={(e) => setSellerId(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            >
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.shopName} ({s.city})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="payout-amount"
              className="block text-xs font-semibold text-[var(--charcoal)]"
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
              className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            />
          </div>

          <div>
            <label
              htmlFor="payout-method"
              className="block text-xs font-semibold text-[var(--charcoal)]"
            >
              Payout Method
            </label>
            <input
              id="payout-method"
              type="text"
              required
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            />
          </div>

          <div>
            <label
              htmlFor="payout-ref"
              className="block text-xs font-semibold text-[var(--charcoal)]"
            >
              Transfer Reference (optional)
            </label>
            <input
              id="payout-ref"
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="e.g. CBE-TX-99102"
              className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            />
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={markPaid}
                onChange={(e) => setMarkPaid(e.target.checked)}
              />
              Mark as PAID immediately
            </label>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? "Saving..." : "Record Payout"}
            </Button>
          </div>
        </form>

        <div className="border-t border-[var(--sand-dark)] pt-4 space-y-3">
          <h3 className="text-sm font-bold text-[var(--charcoal)]">Payout Ledger</h3>
          {payouts.length === 0 ? (
            <p className="text-sm text-[var(--charcoal)]/70">No payouts recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {payouts.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--sand)] p-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[var(--charcoal)]">
                      {p.sellerShopName} · {etb(p.amountMinor)}
                    </p>
                    <p className="text-xs text-[var(--charcoal)]/70">
                      {p.method ?? "Manual"}
                      {p.reference ? ` · Ref: ${p.reference}` : ""} ·{" "}
                      {formatEatDateTime(new Date(p.createdAt))} EAT
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-bold">
                      {p.status}
                    </span>
                    {p.status === "PENDING" && (
                      <>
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
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
