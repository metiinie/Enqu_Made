"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminSellerDto, AdminSellerListDto, SellerStatus } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";

type DecisionType = "APPROVE" | "NEEDS_INFO" | "REJECT" | "SUSPEND" | "REINSTATE" | "REVERIFY";

export function SellersReviewQueue() {
  const [sellers, setSellers] = useState<AdminSellerDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<SellerStatus | "">("PENDING");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadSellers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = statusFilter ? `?status=${statusFilter}` : "";
      const data = await apiFetch<AdminSellerListDto>(`/api/v1/admin/sellers${query}`);
      setSellers(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load seller queue.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadSellers();
  }, [loadSellers]);

  async function openVerificationDocument(sellerId: string, docId: string) {
    setError(null);
    try {
      const signed = await apiFetch<{ signedUrl: string }>(
        `/api/v1/admin/sellers/${sellerId}/documents/${docId}/url`
      );
      window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open verification document.");
    }
  }

  async function decide(sellerId: string, decision: DecisionType) {
    const reason = (reasons[sellerId] ?? "").trim();
    if (decision !== "APPROVE" && decision !== "REVERIFY" && decision !== "REINSTATE" && !reason) {
      setError("Enter a note/reason for the seller before submitting this action.");
      return;
    }
    setBusyId(sellerId);
    setError(null);
    try {
      await apiFetch<AdminSellerDto>(`/api/v1/admin/sellers/${sellerId}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: reason || null }),
      });
      await loadSellers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit seller decision.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.sellersTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.sellersSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="no-scrollbar flex flex-wrap gap-1.5" role="group" aria-label="Seller status filter">
            {(["", "PENDING", "NEEDS_INFO", "APPROVED", "REJECTED", "SUSPENDED"] as const).map(
              (st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st || "ALL"}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    aria-pressed={active}
                    className={`min-h-11 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-[var(--forest)] text-white shadow-sm"
                        : "border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
                    }`}
                  >
                    {st || t("admin.filterAllStatuses")}
                  </button>
                );
              }
            )}
          </div>
          <label htmlFor="seller-status-filter" className="sr-only">
            {t("admin.filterAllStatuses")}
          </label>
          <select
            id="seller-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SellerStatus | "")}
            className="sr-only"
          >
            <option value="">{t("admin.filterAllStatuses")}</option>
            <option value="PENDING">PENDING</option>
            <option value="NEEDS_INFO">NEEDS_INFO</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : sellers.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center text-sm text-[var(--muted)]">
          {t("admin.sellersEmpty")}
        </div>
      ) : (
        <ul className="space-y-4">
          {sellers.map((s) => {
            const busy = busyId === s.id;
            const statusPillClass =
              s.status === "APPROVED"
                ? "bg-[var(--green-strong)] text-white"
                : s.status === "REJECTED" || s.status === "SUSPENDED"
                  ? "bg-[var(--danger)]/15 text-[var(--danger)]"
                  : "bg-[var(--gold)]/25 text-[var(--charcoal)]";
            return (
              <li
                key={s.id}
                className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[var(--forest)]">
                      {s.shopName}
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      {s.applicantName} ({s.applicantEmail}) · {s.city} · Applied{" "}
                      {formatEatDate(new Date(s.appliedAt))}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusPillClass}`}>
                    {s.status}
                  </span>
                </div>

                {s.bio && <p className="text-sm text-[var(--charcoal)]/85">{s.bio}</p>}

                <div className="flex flex-wrap gap-1.5">
                  {s.categories.map((c) => (
                    <span
                      key={c.id}
                      className="rounded-full bg-[var(--offwhite)] border border-[var(--sand-dark)] px-2.5 py-0.5 text-xs text-[var(--charcoal)]"
                    >
                      {c.name}
                    </span>
                  ))}
                </div>

                {/* Private verification documents (audited short-lived signed URLs) */}
                {s.documents.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {s.documents.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => void openVerificationDocument(s.id, doc.id)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] px-3.5 py-1.5 text-xs font-semibold text-[var(--forest)] hover:bg-[var(--sand)]"
                      >
                        <span>View {doc.kind}</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-col gap-3 border-t border-[var(--sand)] pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    aria-label={`Moderation note for ${s.shopName}`}
                    placeholder={t("admin.reasonPlaceholder")}
                    value={reasons[s.id] ?? ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [s.id]: e.target.value }))}
                    className="h-11 flex-1 rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                  />

                  <div className="flex flex-wrap gap-2">
                    {s.status !== "APPROVED" && s.status !== "SUSPENDED" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void decide(s.id, "APPROVE")}
                      >
                        {t("admin.approveSellerBtn")}
                      </Button>
                    )}

                    {s.status === "SUSPENDED" && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => void decide(s.id, "REINSTATE")}
                      >
                        Reinstate shop
                      </Button>
                    )}

                    {(s.status === "PENDING" || s.status === "REJECTED") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void decide(s.id, "NEEDS_INFO")}
                      >
                        {t("admin.needsInfoBtn")}
                      </Button>
                    )}

                    {(s.status === "PENDING" || s.status === "NEEDS_INFO") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => void decide(s.id, "REJECT")}
                      >
                        {t("admin.rejectSellerBtn")}
                      </Button>
                    )}

                    {s.status === "APPROVED" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void decide(s.id, "REVERIFY")}
                        >
                          {t("admin.reverifySellerBtn")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          onClick={() => void decide(s.id, "SUSPEND")}
                        >
                          {t("admin.suspendSellerBtn")}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
