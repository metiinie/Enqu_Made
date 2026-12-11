"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { RefundDto, RefundStatus } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

const REFUND_TABS: Array<{ value: "" | RefundStatus; label: string }> = [
  { value: "", label: "All refunds" },
  { value: "REQUESTED", label: "Requested" },
  { value: "PENDING_MANUAL", label: "Pending Manual" },
  { value: "PROCESSED", label: "Processed" },
  { value: "REJECTED", label: "Rejected" },
];

function refundBadgeStyles(status: RefundStatus): {
  pill: string;
  dot: string;
  label: string;
} {
  switch (status) {
    case "PROCESSED":
      return {
        pill: "border-[var(--green)]/25 bg-[var(--green)]/12 text-[var(--green-strong)]",
        dot: "bg-[var(--green-strong)]",
        label: "Processed",
      };
    case "REQUESTED":
      return {
        pill: "border-[var(--gold)]/45 bg-[var(--gold)]/18 text-[var(--charcoal)]",
        dot: "bg-[var(--gold)]",
        label: "Requested",
      };
    case "PENDING_MANUAL":
      return {
        pill: "border-[var(--clay)]/35 bg-[var(--clay)]/12 text-[var(--clay-strong)]",
        dot: "bg-[var(--clay)]",
        label: "Pending Manual",
      };
    case "REJECTED":
      return {
        pill: "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]",
        dot: "bg-[var(--danger)]",
        label: "Rejected",
      };
    default:
      return {
        pill: "border-[var(--sand-dark)] bg-[var(--sand)] text-[var(--charcoal)]",
        dot: "bg-[var(--muted)]",
        label: status,
      };
  }
}

function RefundStatusPill({ status }: { status: RefundStatus }) {
  const s = refundBadgeStyles(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        s.pill
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} aria-hidden="true" />
      <span>{s.label}</span>
    </span>
  );
}

export function AdminRefundsManager() {
  const [items, setItems] = useState<RefundDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [restockById, setRestockById] = useState<Record<string, boolean>>({});
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRefunds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const rows = await apiFetch<RefundDto[]>(`/api/v1/admin/refunds${qs}`);
      setItems(rows);
      setSelectedId((prev) => {
        if (prev && rows.some((r) => r.id === prev)) return prev;
        return rows[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load refunds.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadRefunds();
  }, [loadRefunds]);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((rf) =>
      `${rf.orderNumber} ${rf.itemTitle ?? ""} ${rf.reason}`.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const selectedRefund = useMemo(
    () => filteredItems.find((r) => r.id === selectedId) ?? filteredItems[0] ?? null,
    [filteredItems, selectedId]
  );

  async function decideRefund(
    refund: RefundDto,
    decision: "APPROVE" | "REJECT",
    forceManual = false
  ) {
    setPendingId(refund.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/admin/refunds/${refund.id}/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          reason: (noteById[refund.id] ?? "").trim() || null,
          forceManual,
          restock: Boolean(restockById[refund.id]),
        }),
      });
      const refundMsg = `Updated refund for ${refund.orderNumber} (${decision.toLowerCase()}).`;
      setNotice(refundMsg);
      showActionToast({
        dedupeKey: `admin-refund-${refund.id}`,
        title: decision === "APPROVE" ? "Refund approved!" : "Refund rejected",
        message: refundMsg,
        tone: decision === "APPROVE" ? "success" : "warning",
      });
      setMobileDrawerOpen(false);
      await loadRefunds();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Refund action failed.");
    } finally {
      setPendingId(null);
    }
  }

  async function markManualProcessed(refund: RefundDto) {
    setPendingId(refund.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/v1/admin/refunds/${refund.id}/mark-processed`, {
        method: "POST",
        body: JSON.stringify({
          referenceNote: (noteById[refund.id] ?? "").trim() || null,
          restock: Boolean(restockById[refund.id]),
        }),
      });
      const processedMsg = `Marked manual refund for ${refund.orderNumber} as processed.`;
      setNotice(processedMsg);
      showActionToast({
        dedupeKey: `admin-refund-${refund.id}`,
        title: "Refund marked processed!",
        message: processedMsg,
      });
      setMobileDrawerOpen(false);
      await loadRefunds();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not mark manual refund processed.");
    } finally {
      setPendingId(null);
    }
  }

  function selectRefund(refundId: string, openOnMobile = false) {
    setSelectedId(refundId);
    if (openOnMobile) {
      setMobileDrawerOpen(true);
    }
  }

  const requestedCount = useMemo(
    () => items.filter((r) => r.status === "REQUESTED").length,
    [items]
  );
  const manualCount = useMemo(
    () => items.filter((r) => r.status === "PENDING_MANUAL").length,
    [items]
  );
  const processedCount = useMemo(
    () => items.filter((r) => r.status === "PROCESSED").length,
    [items]
  );
  const totalRefundMinor = useMemo(
    () => filteredItems.reduce((sum, r) => sum + r.amountMinor, 0),
    [filteredItems]
  );

  function renderRefundInspector(rf: RefundDto, isMobileSheet = false) {
    const busy = pendingId === rf.id;
    const canAct = rf.status === "REQUESTED" || rf.status === "PENDING_MANUAL";

    return (
      <div className="flex h-full flex-col">
        {/* Header */}
        <div className="surface-atelier border-b border-[var(--sand-dark)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[var(--forest-deep)] px-2 py-0.5 font-mono text-xs font-bold text-white">
                  {rf.orderNumber}
                </span>
                <RefundStatusPill status={rf.status} />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--forest)] tabular-nums">
                {etb(rf.amountMinor)}
              </p>
              {rf.itemTitle && (
                <p className="mt-0.5 truncate text-xs font-medium text-[var(--charcoal)]">
                  {rf.itemTitle}
                </p>
              )}
            </div>

            {isMobileSheet && (
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close refund inspector"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/70 p-3.5 text-xs">
            <div>
              <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                Requested
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--charcoal)] tabular-nums">
                {formatEatDateTime(new Date(rf.createdAt))} EAT
              </dd>
            </div>
            <div>
              <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                Processed
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--charcoal)] tabular-nums">
                {rf.processedAt ? `${formatEatDateTime(new Date(rf.processedAt))} EAT` : "Pending"}
              </dd>
            </div>
          </dl>

          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Refund Reason / Dispute Details
            </p>
            <p className="rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)] p-3.5 text-sm leading-relaxed text-[var(--charcoal)]">
              {rf.reason}
            </p>
          </div>
        </div>

        {/* Resolution Controls */}
        {canAct && (
          <div className="space-y-3 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/80 p-5">
            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--sand-dark)] bg-white p-3 text-xs font-medium text-[var(--charcoal)]">
              <input
                type="checkbox"
                checked={Boolean(restockById[rf.id])}
                onChange={(e) =>
                  setRestockById((prev) => ({ ...prev, [rf.id]: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded accent-[var(--forest)]"
              />
              <span>
                Restock item units (leave unchecked if item was already delivered and kept)
              </span>
            </label>

            <div>
              <label
                htmlFor={`refund-note-${rf.id}-${isMobileSheet ? "mobile" : "desktop"}`}
                className="block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]"
              >
                Admin Note / Settlement Reference
              </label>
              <input
                id={`refund-note-${rf.id}-${isMobileSheet ? "mobile" : "desktop"}`}
                type="text"
                value={noteById[rf.id] ?? ""}
                onChange={(e) => setNoteById((prev) => ({ ...prev, [rf.id]: e.target.value }))}
                placeholder="Decision reason or manual bank transfer reference..."
                aria-label="Admin refund note or reference"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {rf.status === "REQUESTED" && (
                <>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void decideRefund(rf, "APPROVE", false)}
                    className="flex-1"
                  >
                    Approve &amp; Refund via Provider
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void decideRefund(rf, "APPROVE", true)}
                    className="flex-1"
                  >
                    Approve (Manual Settlement)
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    disabled={busy}
                    onClick={() => void decideRefund(rf, "REJECT")}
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
                  disabled={busy}
                  onClick={() => void markManualProcessed(rf)}
                  className="w-full"
                >
                  Mark Manual Refund Processed
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.refundsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.refundsSubtitle")}</p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => void loadRefunds()}
          disabled={loading}
        >
          <RefreshCw
            className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {/* 4-Cell Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter("")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "" ? "border-[var(--forest)]/45 shadow-xs" : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Awaiting Decision</span>
            <Clock className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {requestedCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("PENDING_MANUAL")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "PENDING_MANUAL"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Manual Settlement</span>
            <ShieldAlert className="h-4 w-4 text-[var(--clay-strong)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {manualCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("PROCESSED")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "PROCESSED"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Processed</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--green-strong)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
            {processedCount}
          </p>
        </button>

        <div className="rounded-2xl border border-[var(--forest-deep)] bg-[var(--forest-deep)] p-4 text-white">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/75">Refund Volume</span>
            <Banknote className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
            {etb(totalRefundMinor)}
          </p>
        </div>
      </div>

      {/* Unified Tabs + Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div
          className="no-scrollbar flex flex-wrap gap-1.5"
          role="group"
          aria-label="Filter refund status"
        >
          {REFUND_TABS.map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value || "ALL"}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                aria-pressed={active}
                className={cn(
                  "min-h-11 rounded-xl px-3.5 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[var(--forest)] text-white shadow-xs"
                    : "text-[var(--muted)] hover:bg-[var(--offwhite)] hover:text-[var(--charcoal)]"
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <label htmlFor="admin-refund-status-select" className="sr-only">
          Filter refund status
        </label>
        <select
          id="admin-refund-status-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sr-only"
        >
          {REFUND_TABS.map((tab) => (
            <option key={tab.value || "ALL"} value={tab.value}>
              {tab.label}
            </option>
          ))}
        </select>

        <div className="relative w-full lg:max-w-xs">
          <label htmlFor="admin-refund-search" className="sr-only">
            Search order number, item, or reason
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            id="admin-refund-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order #EM-..., item, or reason..."
            className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)]/60 pr-11 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear refund search"
              className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--sand)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--green)]/35 bg-[var(--green)]/12 px-4 py-3 text-sm font-medium text-[var(--green-strong)]"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--green)]/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadRefunds()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-14 animate-pulse rounded-2xl bg-[var(--sand)]/60" />
          <div className="h-56 animate-pulse rounded-2xl bg-[var(--sand)]/45" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center space-y-3">
          <RotateCcw className="mx-auto h-8 w-8 text-[var(--forest)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--charcoal)]">{t("admin.refundsEmpty")}</p>
          {(statusFilter || searchQuery) && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setStatusFilter("");
                setSearchQuery("");
              }}
            >
              Reset filters
            </Button>
          )}
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.85fr)]">
          {/* Desktop Table */}
          <div className="min-w-0">
            <div className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--sand-dark)] bg-[var(--offwhite)] text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      <th className="px-4 py-3.5">Order &amp; Item</th>
                      <th className="px-3 py-3.5">Reason</th>
                      <th className="px-3 py-3.5">Status</th>
                      <th className="px-4 py-3.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sand-dark)]/60">
                    {filteredItems.map((rf) => {
                      const isSelected = selectedRefund?.id === rf.id;
                      return (
                        <tr
                          key={rf.id}
                          onClick={() => selectRefund(rf.id, false)}
                          className={cn(
                            "cursor-pointer transition-colors",
                            isSelected
                              ? "bg-[var(--sand)]/45"
                              : "hover:bg-[var(--offwhite)]/90"
                          )}
                        >
                          <td className="relative px-4 py-3.5 whitespace-nowrap">
                            {isSelected && (
                              <span
                                className="absolute inset-y-0 left-0 w-1 bg-[var(--forest)]"
                                aria-hidden="true"
                              />
                            )}
                            <p className="font-mono text-xs font-bold text-[var(--forest)] whitespace-nowrap">
                              {rf.orderNumber}
                            </p>
                            <p className="mt-0.5 max-w-[175px] truncate text-xs font-medium text-[var(--charcoal)]">
                              {rf.itemTitle ?? "Order refund"}
                            </p>
                            <p className="text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap">
                              {formatEatDateTime(new Date(rf.createdAt))}
                            </p>
                          </td>

                          <td className="px-3 py-3.5">
                            <p className="line-clamp-2 max-w-[190px] text-xs text-[var(--charcoal)]/85">
                              {rf.reason}
                            </p>
                          </td>

                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <RefundStatusPill status={rf.status} />
                          </td>

                          <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">
                            <p className="font-bold text-[var(--charcoal)]">
                              {etb(rf.amountMinor)}
                            </p>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                selectRefund(rf.id, true);
                              }}
                              aria-label={`Resolve refund for ${rf.orderNumber}`}
                              className={cn(
                                "mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold",
                                isSelected
                                  ? "text-[var(--forest)]"
                                  : "text-[var(--muted)] hover:text-[var(--forest)]"
                              )}
                            >
                              <span>{isSelected ? "Resolving" : "Resolve"}</span>
                              <ChevronRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Cards */}
            <ul className="space-y-3 md:hidden">
              {filteredItems.map((rf) => {
                const isSelected = selectedRefund?.id === rf.id;
                return (
                  <li
                    key={rf.id}
                    className={cn(
                      "rounded-2xl border bg-white p-4 space-y-3",
                      isSelected
                        ? "border-[var(--forest)] ring-1 ring-[var(--forest)]/25"
                        : "border-[var(--sand-dark)]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-[var(--forest)]">
                          {rf.orderNumber}
                        </p>
                        <p className="mt-0.5 truncate text-sm font-semibold text-[var(--charcoal)]">
                          {rf.itemTitle ?? "Order refund"}
                        </p>
                        <p className="text-xs text-[var(--muted)] tabular-nums">
                          {formatEatDateTime(new Date(rf.createdAt))} EAT
                        </p>
                      </div>
                      <RefundStatusPill status={rf.status} />
                    </div>

                    <p className="line-clamp-2 rounded-xl bg-[var(--offwhite)] p-2.5 text-xs text-[var(--charcoal)]">
                      {rf.reason}
                    </p>

                    <div className="flex items-center justify-between gap-2 border-t border-[var(--sand)] pt-3">
                      <p className="text-base font-bold text-[var(--charcoal)] tabular-nums">
                        {etb(rf.amountMinor)}
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "primary" : "secondary"}
                        onClick={() => selectRefund(rf.id, true)}
                      >
                        Resolve
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right Sticky Desktop Resolution Panel */}
          {selectedRefund && (
            <aside
              aria-label="Selected refund inspector"
              className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-xs lg:sticky lg:top-24 lg:block"
            >
              {renderRefundInspector(selectedRefund, false)}
            </aside>
          )}
        </div>
      )}

      {/* Mobile Slide-Over Inspector */}
      {mobileDrawerOpen && selectedRefund && (
        <div
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Resolve refund ${selectedRefund.orderNumber}`}
        >
          <div
            className="fixed inset-0 bg-[var(--charcoal)]/55 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            {renderRefundInspector(selectedRefund, true)}
          </div>
        </div>
      )}
    </div>
  );
}
