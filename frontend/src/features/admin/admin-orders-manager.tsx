"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { SellerOrderItemControls } from "@/features/seller/seller-order-item-controls";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AdminOrderDetailDto,
  AdminOrderListDto,
  AdminOrderSummaryDto,
  OrderStatus,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";

const ORDER_STATUSES: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAID",
  "COMPLETED",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
];

export function AdminOrdersManager() {
  const [items, setItems] = useState<AdminOrderSummaryDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderDetailDto | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());
      const res = await apiFetch<AdminOrderListDto>(`/api/v1/admin/orders?${qs.toString()}`);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  async function inspectOrder(orderId: string) {
    try {
      const detail = await apiFetch<AdminOrderDetailDto>(`/api/v1/admin/orders/${orderId}`);
      setSelectedOrder(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load order detail.");
    }
  }

  async function toggleRankExclusion(itemId: string, currentlyExcluded: boolean) {
    if (!selectedOrder) return;
    setBusyItemId(itemId);
    setError(null);
    try {
      if (currentlyExcluded) {
        await apiFetch(`/api/v1/admin/order-items/${itemId}/rank-exclusion`, {
          method: "DELETE",
        });
      } else {
        await apiFetch(`/api/v1/admin/order-items/${itemId}/rank-exclusion`, {
          method: "POST",
          body: JSON.stringify({ reason: "Excluded from public rankings by admin review" }),
        });
      }
      await inspectOrder(selectedOrder.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update ranking exclusion.");
    } finally {
      setBusyItemId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search order number (EM-...)..."
          aria-label="Search order number"
          className="h-11 flex-1 min-w-[200px] rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by order status"
          className="h-11 rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
        >
          <option value="">All order statuses</option>
          {ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <Button type="button" variant="secondary" onClick={() => void loadOrders()}>
          Refresh
        </Button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-[var(--danger)]/10 p-3 text-sm text-[var(--danger)]"
        >
          {error}
        </p>
      )}

      {/* Selected Order Inspector */}
      {selectedOrder && (
        <section className="overflow-hidden rounded-2xl border-2 border-[var(--forest)] bg-white shadow-sm">
          <div className="tibeb-rule h-1 w-full" aria-hidden="true" />
          <div className="space-y-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs font-bold text-[var(--forest)]">
                {selectedOrder.orderNumber}
              </p>
              <h2 className="font-display text-xl font-bold text-[var(--forest)] tabular-nums">
                {selectedOrder.status} · {etb(selectedOrder.totalMinor)}
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Customer: {selectedOrder.customerName} ({selectedOrder.customerEmail}) · Payment:{" "}
                {selectedOrder.paymentStatus}
              </p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedOrder(null)}>
              Close inspector
            </Button>
          </div>

          <div className="divide-y divide-[var(--sand)]">
            {selectedOrder.items.map((item) => {
              const isExcluded = Boolean(item.rankExcludedAt);
              return (
                <div key={item.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[var(--charcoal)]">{item.titleSnapshot}</p>
                      <p className="text-xs text-[var(--muted)]">
                        Shop: {item.sellerShopName} · {etb(item.unitPriceMinor)} × {item.quantity} ·
                        Fee: {etb(item.platformFeeMinor)}
                        {item.refundedMinor > 0 ? ` · Refunded: ${etb(item.refundedMinor)}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isExcluded && (
                        <span className="rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-xs font-bold text-[var(--charcoal)]">
                          Rank Excluded
                        </span>
                      )}
                      <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-bold">
                        {item.status}
                      </span>
                      {item.status === "DELIVERED" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busyItemId === item.id}
                          onClick={() => void toggleRankExclusion(item.id, isExcluded)}
                        >
                          {isExcluded ? "Include in rankings" : "Exclude from rankings"}
                        </Button>
                      )}
                    </div>
                  </div>

                  {selectedOrder.paymentStatus === "SUCCESS" && (
                    <SellerOrderItemControls
                      orderId={selectedOrder.id}
                      itemId={item.id}
                      currentStatus={item.status}
                      isAdmin
                      onUpdated={() => {
                        void inspectOrder(selectedOrder.id);
                        void loadOrders();
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-[var(--sand-dark)] pt-3">
            <h3 className="text-sm font-bold text-[var(--charcoal)]">Shipment Event History</h3>
            <div className="mt-2 space-y-2">
              {selectedOrder.shipments.map((sh) => (
                <div key={sh.id} className="rounded-xl bg-[var(--offwhite)] p-3 text-xs space-y-1">
                  <p className="font-semibold text-[var(--forest)]">
                    {sh.method} · {sh.status}
                    {sh.trackingRef ? ` · Ref: ${sh.trackingRef}` : ""}
                  </p>
                  <ul className="space-y-0.5">
                    {sh.events.map((ev) => (
                      <li key={ev.id}>
                        <strong>{ev.status}</strong> — {formatEatDateTime(new Date(ev.createdAt))}{" "}
                        EAT
                        {ev.note ? ` (${ev.note})` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
          </div>
        </section>
      )}

      {/* List */}
      {loading ? (
        <p className="text-sm text-[var(--muted)]">{t("common.loading")}</p>
      ) : items.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center">
          <p className="text-sm text-[var(--muted)]">{t("admin.ordersEmpty")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((ord) => (
            <article
              key={ord.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-4 shadow-sm"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--forest)]">
                    {ord.orderNumber}
                  </span>
                  <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold">
                    {ord.status}
                  </span>
                  <span className="text-xs text-[var(--muted)]">Payment: {ord.paymentStatus}</span>
                </div>
                <p className="mt-1 text-sm font-medium text-[var(--charcoal)]">
                  {ord.customerName} ({ord.customerEmail}) · {ord.itemCount} unit(s)
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {formatEatDateTime(new Date(ord.placedAt))} EAT
                  {ord.refundedMinor > 0 ? ` · Refunded: ${etb(ord.refundedMinor)}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <p className="text-base font-bold text-[var(--charcoal)]">{etb(ord.totalMinor)}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void inspectOrder(ord.id)}
                >
                  Inspect
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
