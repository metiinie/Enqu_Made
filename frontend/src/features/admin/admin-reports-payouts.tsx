"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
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
    return <p className="text-sm text-[var(--charcoal)]/70">{t("common.loading")}</p>;
  }

  return (
    <div className="space-y-8">
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-[var(--danger)]/10 p-3 text-sm text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      {reports && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase text-[var(--charcoal)]/65">
                Gross Paid Merchandise
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--charcoal)]">
                {etb(reports.grossPaidMerchandiseMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--charcoal)]/65">
                Delivery fees collected: {etb(reports.deliveryFeesCollectedMinor)}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase text-[var(--charcoal)]/65">
                Net Delivered Merchandise
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--green-strong)]">
                {etb(reports.netDeliveredMerchandiseMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--danger)]">
                Processed refunds: {etb(reports.processedRefundsMinor)}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-5">
              <p className="text-xs font-semibold uppercase text-[var(--charcoal)]/65">
                Platform Commission Earned
              </p>
              <p className="mt-2 text-2xl font-bold text-[var(--charcoal)]">
                {etb(reports.platformFeesEarnedMinor)}
              </p>
              <p className="mt-1 text-xs text-[var(--charcoal)]/65">
                Payouts settled: {etb(reports.payoutsPaidMinor)}
              </p>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6">
              <h2 className="text-lg font-bold text-[var(--charcoal)]">Orders by Status</h2>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                {Object.entries(reports.ordersByStatus).map(([st, cnt]) => (
                  <div
                    key={st}
                    className="flex items-center justify-between rounded-lg bg-[var(--sand)]/50 px-3 py-2"
                  >
                    <dt className="text-xs font-semibold">{st}</dt>
                    <dd className="font-bold">{cnt}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6">
              <h2 className="text-lg font-bold text-[var(--charcoal)]">
                Best-Selling Categories (Net Delivered)
              </h2>
              {reports.topCategories.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--charcoal)]/70">No delivered sales yet.</p>
              ) : (
                <ul className="mt-4 space-y-2 text-sm">
                  {reports.topCategories.map((cat) => (
                    <li
                      key={cat.categoryId}
                      className="flex items-center justify-between rounded-lg bg-[var(--sand)]/40 px-3 py-2"
                    >
                      <span>
                        <strong>{cat.categoryName}</strong> ({cat.deliveredUnits} units)
                      </span>
                      <span className="font-bold">{etb(cat.netSalesMinor)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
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
        <h2 className="text-lg font-bold text-[var(--charcoal)]">Record Manual Seller Payout</h2>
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
              className="mt-1 h-11 w-full rounded-lg border border-[var(--sand-dark)] bg-white px-3 text-sm"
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
              className="mt-1 h-11 w-full rounded-lg border border-[var(--sand-dark)] px-3 text-sm"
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
              className="mt-1 h-11 w-full rounded-lg border border-[var(--sand-dark)] px-3 text-sm"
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
              className="mt-1 h-11 w-full rounded-lg border border-[var(--sand-dark)] px-3 text-sm"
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
