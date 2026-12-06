"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { RefundDto, RefundStatus } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";

const REFUND_STATUSES: RefundStatus[] = ["REQUESTED", "PENDING_MANUAL", "PROCESSED", "REJECTED"];

export function AdminRefundsManager() {
  const [items, setItems] = useState<RefundDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [restockById, setRestockById] = useState<Record<string, boolean>>({});
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRefunds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const rows = await apiFetch<RefundDto[]>(`/api/v1/admin/refunds${qs}`);
      setItems(rows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load refunds.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadRefunds();
  }, [loadRefunds]);

  async function decideRefund(
    refundId: string,
    decision: "APPROVE" | "REJECT",
    forceManual = false
  ) {
    setPendingId(refundId);
    setError(null);
    try {
      await apiFetch(`/api/v1/admin/refunds/${refundId}/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          reason: (noteById[refundId] ?? "").trim() || null,
          forceManual,
          restock: Boolean(restockById[refundId]),
        }),
      });
      await loadRefunds();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Refund action failed.");
    } finally {
      setPendingId(null);
    }
  }

  async function markManualProcessed(refundId: string) {
    setPendingId(refundId);
    setError(null);
    try {
      await apiFetch(`/api/v1/admin/refunds/${refundId}/mark-processed`, {
        method: "POST",
        body: JSON.stringify({
          referenceNote: (noteById[refundId] ?? "").trim() || null,
          restock: Boolean(restockById[refundId]),
        }),
      });
      await loadRefunds();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not mark manual refund processed.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter refund status"
          className="h-11 rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
        >
          <option value="">All refund statuses</option>
          {REFUND_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <Button type="button" variant="secondary" onClick={() => void loadRefunds()}>
          Refresh
        </Button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-[var(--muted)]">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center">
          <p className="text-sm text-[var(--muted)]">{t("admin.refundsEmpty")}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((rf) => (
            <article
              key={rf.id}
              className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-bold text-[var(--forest)]">
                    {rf.orderNumber}
                  </p>
                  <p className="text-lg font-bold text-[var(--charcoal)] tabular-nums">
                    {etb(rf.amountMinor)}{" "}
                    {rf.itemTitle ? (
                      <span className="text-sm font-normal text-[var(--muted)]">
                        · {rf.itemTitle}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    Requested {formatEatDateTime(new Date(rf.createdAt))} EAT
                    {rf.processedAt
                      ? ` · Processed ${formatEatDateTime(new Date(rf.processedAt))} EAT`
                      : ""}
                  </p>
                </div>
                <span className="rounded-full bg-[var(--sand)] px-3 py-1 text-xs font-bold">
                  {rf.status}
                </span>
              </div>

              <p className="rounded-lg bg-[var(--offwhite)] p-3 text-sm text-[var(--charcoal)]">
                {rf.reason}
              </p>

              {(rf.status === "REQUESTED" || rf.status === "PENDING_MANUAL") && (
                <div className="space-y-3 border-t border-[var(--sand)] pt-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-xs font-medium text-[var(--charcoal)]">
                      <input
                        type="checkbox"
                        checked={Boolean(restockById[rf.id])}
                        onChange={(e) =>
                          setRestockById((prev) => ({ ...prev, [rf.id]: e.target.checked }))
                        }
                      />
                      Restock item units (leave unchecked if item was already delivered and kept)
                    </label>
                  </div>

                  <input
                    type="text"
                    value={noteById[rf.id] ?? ""}
                    onChange={(e) => setNoteById((prev) => ({ ...prev, [rf.id]: e.target.value }))}
                    placeholder="Admin decision reason or manual bank transfer reference..."
                    aria-label="Admin refund note or reference"
                    className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                  />

                  <div className="flex flex-wrap gap-2">
                    {rf.status === "REQUESTED" && (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={pendingId === rf.id}
                          onClick={() => void decideRefund(rf.id, "APPROVE", false)}
                        >
                          Approve & Refund via Provider
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pendingId === rf.id}
                          onClick={() => void decideRefund(rf.id, "APPROVE", true)}
                        >
                          Approve (Manual Settlement)
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={pendingId === rf.id}
                          onClick={() => void decideRefund(rf.id, "REJECT")}
                        >
                          Reject
                        </Button>
                      </>
                    )}

                    {rf.status === "PENDING_MANUAL" && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={pendingId === rf.id}
                        onClick={() => void markManualProcessed(rf.id)}
                      >
                        Mark Manual Refund Processed
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
