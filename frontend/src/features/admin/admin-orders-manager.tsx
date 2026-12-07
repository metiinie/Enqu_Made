"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  MapPin,
  PackageCheck,
  Receipt,
  RefreshCw,
  Search,
  Truck,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { computeOrderProgress } from "@/features/orders/order-progress";
import { SellerOrderItemControls } from "@/features/seller/seller-order-item-controls";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AdminOrderDetailDto,
  AdminOrderListDto,
  AdminOrderSummaryDto,
  OrderStatus,
  PaymentStatus,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

const ORDER_STATUS_TABS: Array<{ value: "" | OrderStatus; label: string }> = [
  { value: "", label: "All orders" },
  { value: "PAID", label: "Paid" },
  { value: "COMPLETED", label: "Completed" },
  { value: "PENDING_PAYMENT", label: "Pending Payment" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "EXPIRED", label: "Expired" },
  { value: "FAILED", label: "Failed" },
];

function orderStatusBadge(status: OrderStatus): { pill: string; dot: string; label: string } {
  switch (status) {
    case "COMPLETED":
      return {
        pill: "border-[var(--green)]/25 bg-[var(--green)]/12 text-[var(--green-strong)]",
        dot: "bg-[var(--green-strong)]",
        label: "Completed",
      };
    case "PAID":
      return {
        pill: "border-[var(--forest)]/25 bg-[var(--forest)]/10 text-[var(--forest)]",
        dot: "bg-[var(--forest)]",
        label: "Paid",
      };
    case "PENDING_PAYMENT":
      return {
        pill: "border-[var(--gold)]/45 bg-[var(--gold)]/18 text-[var(--charcoal)]",
        dot: "bg-[var(--gold)]",
        label: "Pending Payment",
      };
    case "CANCELLED":
    case "FAILED":
      return {
        pill: "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]",
        dot: "bg-[var(--danger)]",
        label: status === "CANCELLED" ? "Cancelled" : "Failed",
      };
    case "EXPIRED":
    default:
      return {
        pill: "border-[var(--sand-dark)] bg-[var(--sand)] text-[var(--muted)]",
        dot: "bg-[var(--muted)]",
        label: status === "EXPIRED" ? "Expired" : status,
      };
  }
}

function paymentStatusClass(status: PaymentStatus): string {
  switch (status) {
    case "SUCCESS":
      return "text-[var(--green-strong)] bg-[var(--green)]/10 border-[var(--green)]/25";
    case "FAILED":
      return "text-[var(--danger)] bg-[var(--danger)]/10 border-[var(--danger)]/25";
    default:
      return "text-[var(--charcoal)] bg-[var(--gold)]/15 border-[var(--gold)]/40";
  }
}

function OrderStatusPill({ status }: { status: OrderStatus }) {
  const s = orderStatusBadge(status);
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

function LifecyclePipeline({ order }: { order: AdminOrderDetailDto }) {
  const isTerminalNegative =
    order.status === "CANCELLED" || order.status === "FAILED" || order.status === "EXPIRED";
  const isPaid =
    order.paymentStatus === "SUCCESS" || order.status === "PAID" || order.status === "COMPLETED";
  const progress = computeOrderProgress(order);
  const isCompleted = order.status === "COMPLETED" || progress.allActiveDelivered;
  const allFulfilmentStarted =
    isCompleted || (isPaid && progress.allActiveAcceptedOrBeyond);
  const partialFulfilment =
    !allFulfilmentStarted && isPaid && progress.anyActiveAcceptedOrBeyond;

  const steps = [
    { label: "Placed", done: true, partial: false },
    { label: "Paid", done: isPaid, partial: false },
    {
      label: partialFulfilment ? "Partial Fulfilment" : "Fulfilment",
      done: allFulfilmentStarted,
      partial: partialFulfilment,
    },
    {
      label: isTerminalNegative ? order.status : "Completed",
      done: isCompleted,
      partial: false,
      negative: isTerminalNegative,
    },
  ];

  return (
    <div className="rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/75 p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
          Order Lifecycle Progress
        </p>
        {progress.isMultiSeller && progress.activeShipmentsCount > 0 && (
          <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--charcoal)] tabular-nums">
            {progress.deliveredShipmentsCount}/{progress.activeShipmentsCount} shipments delivered
          </span>
        )}
      </div>
      <ol className="grid grid-cols-4 gap-2">
        {steps.map((step, idx) => (
          <li key={step.label} className="min-w-0">
            <div
              className={cn(
                "h-1.5 w-full rounded-full",
                step.negative
                  ? "bg-[var(--danger)]"
                  : step.done
                    ? "bg-[var(--forest)]"
                    : step.partial
                      ? "bg-[var(--gold)]"
                      : "bg-[var(--sand-dark)]"
              )}
            />
            <p
              className={cn(
                "mt-1.5 truncate text-[11px] font-semibold",
                step.negative
                  ? "text-[var(--danger)]"
                  : step.done
                    ? "text-[var(--forest)]"
                    : step.partial
                      ? "text-[var(--charcoal)]"
                      : "text-[var(--muted)]"
              )}
            >
              {idx + 1}. {step.label}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function AdminOrdersManager() {
  const [items, setItems] = useState<AdminOrderSummaryDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderDetailDto | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const inspectOrder = useCallback(async (orderId: string, openMobileDrawer = false) => {
    setSelectedOrderId(orderId);
    if (openMobileDrawer) {
      setMobileDrawerOpen(true);
    }
    setDetailLoading(true);
    try {
      const detail = await apiFetch<AdminOrderDetailDto>(`/api/v1/admin/orders/${orderId}`);
      setSelectedOrder(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load order detail.");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());
      qs.set("limit", "100");
      const res = await apiFetch<AdminOrderListDto>(`/api/v1/admin/orders?${qs.toString()}`);
      setItems(res.items);
      setTotal(res.total);

      const firstItem = res.items[0];
      if (firstItem) {
        const keepId =
          selectedOrderId && res.items.some((i) => i.id === selectedOrderId)
            ? selectedOrderId
            : firstItem.id;
        void inspectOrder(keepId, false);
      } else {
        setSelectedOrderId(null);
        setSelectedOrder(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, selectedOrderId, inspectOrder]);

  useEffect(() => {
    void loadOrders();
    // Intentionally omit selectedOrderId so clicking a row doesn't trigger a list reload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, search]);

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
      await inspectOrder(selectedOrder.id, false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update ranking exclusion.");
    } finally {
      setBusyItemId(null);
    }
  }

  const paidInView = useMemo(
    () => items.filter((i) => i.status === "PAID").length,
    [items]
  );
  const completedInView = useMemo(
    () => items.filter((i) => i.status === "COMPLETED").length,
    [items]
  );
  const volumeMinorInView = useMemo(
    () => items.reduce((sum, i) => sum + i.totalMinor, 0),
    [items]
  );

  function renderOrderInspector(order: AdminOrderDetailDto, isMobileSheet = false) {
    return (
      <div className="flex h-full flex-col">
        {/* Inspector Header */}
        <div className="surface-atelier border-b border-[var(--sand-dark)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-[var(--forest-deep)] px-2 py-0.5 font-mono text-xs font-bold text-white">
                  {order.orderNumber}
                </span>
                <OrderStatusPill status={order.status} />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-[var(--forest)] tabular-nums">
                {etb(order.totalMinor)}
              </p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                {order.customerName} ({order.customerEmail})
              </p>
            </div>

            {isMobileSheet && (
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close order inspector"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Inspector Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <LifecyclePipeline order={order} />

          {/* Mini Financial Strip */}
          <dl className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--sand-dark)] bg-white p-3 text-xs">
            <div>
              <dt className="text-[var(--muted)]">Subtotal</dt>
              <dd className="mt-0.5 font-bold text-[var(--charcoal)] tabular-nums">
                {etb(order.subtotalMinor)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Delivery</dt>
              <dd className="mt-0.5 font-bold text-[var(--charcoal)] tabular-nums">
                {etb(order.deliveryFeeMinor)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Payment</dt>
              <dd className="mt-0.5">
                <span
                  className={cn(
                    "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
                    paymentStatusClass(order.paymentStatus)
                  )}
                >
                  {order.paymentStatus}
                </span>
              </dd>
            </div>
          </dl>

          {/* Delivery Destination */}
          <div className="rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/60 p-3.5 text-xs space-y-1">
            <p className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[var(--muted)]">
              <MapPin className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
              <span>Delivery Destination</span>
            </p>
            <p className="font-semibold text-[var(--charcoal)]">
              {order.shippingAddress.fullName ?? order.customerName}
              {order.shippingAddress.phone ? ` · ${order.shippingAddress.phone}` : ""}
            </p>
            <p className="text-[var(--charcoal)]/85">
              {[
                order.shippingAddress.line1,
                order.shippingAddress.subCity,
                order.shippingAddress.city,
              ]
                .filter(Boolean)
                .join(", ")}
              {order.shippingAddress.zoneName ? ` (${order.shippingAddress.zoneName})` : ""}
            </p>
            {order.customerNote && (
              <p className="mt-1 rounded-lg bg-white px-2.5 py-1.5 text-[var(--charcoal)]">
                <span className="font-semibold">Note:</span> {order.customerNote}
              </p>
            )}
          </div>

          {/* Order Items & Admin Fulfilment / Rank Exclusion Controls */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
              Order Items ({order.items.length})
            </p>
            <div className="space-y-3">
              {order.items.map((item) => {
                const isExcluded = Boolean(item.rankExcludedAt);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--sand-dark)] bg-white p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm text-[var(--charcoal)]">
                          {item.titleSnapshot}
                        </p>
                        <p className="text-xs text-[var(--muted)] tabular-nums">
                          {item.sellerShopName} · {etb(item.unitPriceMinor)} × {item.quantity} · Fee{" "}
                          {etb(item.platformFeeMinor)}
                          {item.refundedMinor > 0
                            ? ` · Refunded ${etb(item.refundedMinor)}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isExcluded && (
                          <span className="rounded-full bg-[var(--gold)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--charcoal)]">
                            Rank Excluded
                          </span>
                        )}
                        <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--charcoal)]">
                          {item.status}
                        </span>
                      </div>
                    </div>

                    {item.status === "DELIVERED" && (
                      <div className="pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busyItemId === item.id}
                          onClick={() => void toggleRankExclusion(item.id, isExcluded)}
                        >
                          {isExcluded ? "Include in rankings" : "Exclude from rankings"}
                        </Button>
                      </div>
                    )}

                    {order.paymentStatus === "SUCCESS" && (
                      <SellerOrderItemControls
                        orderId={order.id}
                        itemId={item.id}
                        currentStatus={item.status}
                        isAdmin
                        onUpdated={() => {
                          void inspectOrder(order.id, false);
                          void loadOrders();
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Vertical Shipment Event Timeline */}
          <div className="space-y-3 border-t border-[var(--sand-dark)]/70 pt-4">
            <h3 className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
              <Truck className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
              <span>Shipment Event History</span>
            </h3>

            {order.shipments.length === 0 ? (
              <p className="text-xs text-[var(--muted)]">No shipments recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {order.shipments.map((sh) => (
                  <div
                    key={sh.id}
                    className="rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/70 p-3.5 text-xs space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--forest)]">
                        {sh.method} · {sh.status}
                      </span>
                      {sh.trackingRef && (
                        <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] text-[var(--charcoal)] border border-[var(--sand-dark)]">
                          Ref: {sh.trackingRef}
                        </span>
                      )}
                    </div>

                    <ul className="relative space-y-2.5 border-l-2 border-[var(--sand-dark)] pl-3.5">
                      {sh.events.map((ev) => (
                        <li key={ev.id} className="relative">
                          <span
                            className="absolute -left-[19px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[var(--forest)]"
                            aria-hidden="true"
                          />
                          <p className="font-semibold text-[var(--charcoal)]">{ev.status}</p>
                          <p className="text-[11px] text-[var(--muted)] tabular-nums">
                            {formatEatDateTime(new Date(ev.createdAt))} EAT
                          </p>
                          {ev.note && (
                            <p className="mt-0.5 text-[var(--charcoal)]/85">{ev.note}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Refunds if present */}
          {order.refunds.length > 0 && (
            <div className="space-y-2 border-t border-[var(--sand-dark)]/70 pt-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Refund Records ({order.refunds.length})
              </p>
              <ul className="space-y-2 text-xs">
                {order.refunds.map((rf) => (
                  <li
                    key={rf.id}
                    className="rounded-xl border border-[var(--gold)]/55 bg-[var(--gold)]/12 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold text-[var(--charcoal)]">
                      <span>{rf.status}</span>
                      <span className="tabular-nums">{etb(rf.amountMinor)}</span>
                    </div>
                    <p className="mt-1 text-[var(--charcoal)]/85">{rf.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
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
            {t("admin.ordersTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.ordersSubtitle")}</p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => void loadOrders()}
          disabled={loading}
        >
          <RefreshCw
            className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {/* 4-Cell Editorial Telemetry Strip */}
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
            <span className="text-xs font-semibold text-[var(--muted)]">Total Orders</span>
            <PackageCheck className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("PAID")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "PAID"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Paid · In Fulfilment</span>
            <Clock className="h-4 w-4 text-[var(--clay-strong)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {paidInView}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("COMPLETED")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "COMPLETED"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Completed</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--green-strong)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
            {completedInView}
          </p>
        </button>

        <div className="rounded-2xl border border-[var(--forest-deep)] bg-[var(--forest-deep)] p-4 text-white">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/75">View Volume</span>
            <CreditCard className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-xl font-bold text-white tabular-nums sm:text-2xl">
            {etb(volumeMinorInView)}
          </p>
        </div>
      </div>

      {/* Unified Lifecycle Status Tabs + Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div
          className="no-scrollbar flex flex-wrap gap-1.5"
          role="group"
          aria-label="Filter by order status"
        >
          {ORDER_STATUS_TABS.map((tab) => {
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

        <label htmlFor="admin-orders-status-select" className="sr-only">
          Filter by order status
        </label>
        <select
          id="admin-orders-status-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="sr-only"
        >
          {ORDER_STATUS_TABS.map((tab) => (
            <option key={tab.value || "ALL"} value={tab.value}>
              {tab.label}
            </option>
          ))}
        </select>

        <div className="relative w-full lg:max-w-xs">
          <label htmlFor="admin-order-search" className="sr-only">
            Search order number
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            id="admin-order-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #EM-... or buyer..."
            className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)]/60 pr-11 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear order search"
              className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--sand)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadOrders()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* Master-Detail Order Ledger */}
      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-14 animate-pulse rounded-2xl bg-[var(--sand)]/60" />
          <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]/45" />
        </div>
      ) : items.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center space-y-3">
          <Receipt className="mx-auto h-8 w-8 text-[var(--forest)]" aria-hidden="true" />
          <p className="text-sm font-medium text-[var(--charcoal)]">{t("admin.ordersEmpty")}</p>
          {(statusFilter || search) && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setStatusFilter("");
                setSearch("");
              }}
            >
              Reset filters
            </Button>
          )}
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.85fr)]">
          {/* Left Master Orders Table (md+) & Compact Mobile Stack */}
          <div className="min-w-0">
            <div className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--sand-dark)] bg-[var(--offwhite)] text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      <th className="px-4 py-3.5">Order</th>
                      <th className="px-3 py-3.5">Customer</th>
                      <th className="px-3 py-3.5">Status</th>
                      <th className="px-4 py-3.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--sand-dark)]/60">
                    {items.map((ord) => {
                      const isSelected = selectedOrderId === ord.id;
                      return (
                        <tr
                          key={ord.id}
                          onClick={() => void inspectOrder(ord.id, false)}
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
                              {ord.orderNumber}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap">
                              {formatEatDateTime(new Date(ord.placedAt))} · {ord.itemCount} unit(s)
                            </p>
                          </td>

                          <td className="max-w-[170px] px-3 py-3.5">
                            <p className="truncate font-medium text-[var(--charcoal)]">
                              {ord.customerName}
                            </p>
                            <p className="truncate text-xs text-[var(--muted)]">
                              {ord.customerEmail}
                            </p>
                          </td>

                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <OrderStatusPill status={ord.status} />
                              <span
                                className={cn(
                                  "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase",
                                  paymentStatusClass(ord.paymentStatus)
                                )}
                              >
                                {ord.paymentStatus}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">
                            <p className="font-bold text-[var(--charcoal)]">
                              {etb(ord.totalMinor)}
                            </p>
                            {ord.refundedMinor > 0 ? (
                              <p className="text-[11px] font-medium text-[var(--danger)]">
                                -{etb(ord.refundedMinor)}
                              </p>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void inspectOrder(ord.id, true);
                                }}
                                aria-label={`Inspect ${ord.orderNumber}`}
                                className={cn(
                                  "mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold",
                                  isSelected ? "text-[var(--forest)]" : "text-[var(--muted)] hover:text-[var(--forest)]"
                                )}
                              >
                                <span>{isSelected ? "Inspecting" : "Inspect"}</span>
                                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Card List (< md) */}
            <ul className="space-y-3 md:hidden">
              {items.map((ord) => {
                const isSelected = selectedOrderId === ord.id;
                return (
                  <li
                    key={ord.id}
                    className={cn(
                      "rounded-2xl border bg-white p-4 space-y-3 transition-colors",
                      isSelected
                        ? "border-[var(--forest)] ring-1 ring-[var(--forest)]/25"
                        : "border-[var(--sand-dark)]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-[var(--forest)]">
                          {ord.orderNumber}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[var(--charcoal)]">
                          {ord.customerName}
                        </p>
                        <p className="text-xs text-[var(--muted)]">
                          {ord.itemCount} unit(s) · {formatEatDateTime(new Date(ord.placedAt))} EAT
                        </p>
                      </div>
                      <OrderStatusPill status={ord.status} />
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-[var(--sand)] pt-3">
                      <div>
                        <p className="text-base font-bold text-[var(--charcoal)] tabular-nums">
                          {etb(ord.totalMinor)}
                        </p>
                        {ord.refundedMinor > 0 && (
                          <p className="text-xs text-[var(--danger)] tabular-nums">
                            Refunded: {etb(ord.refundedMinor)}
                          </p>
                        )}
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "primary" : "secondary"}
                        onClick={() => void inspectOrder(ord.id, true)}
                      >
                        Inspect
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right Sticky Desktop Order Dossier & Timeline */}
          <aside
            aria-label="Selected order inspector"
            className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-xs lg:sticky lg:top-24 lg:block"
          >
            {detailLoading && !selectedOrder ? (
              <div className="space-y-3 p-6" aria-busy="true">
                <div className="h-16 animate-pulse rounded-xl bg-[var(--sand)]" />
                <div className="h-44 animate-pulse rounded-xl bg-[var(--sand)]/70" />
              </div>
            ) : selectedOrder ? (
              renderOrderInspector(selectedOrder, false)
            ) : (
              <div className="p-8 text-center text-sm text-[var(--muted)]">
                Select an order to inspect items, fulfilment controls, and shipment timeline.
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Mobile / Tablet Slide-Over Order Inspector */}
      {mobileDrawerOpen && selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect order ${selectedOrder.orderNumber}`}
        >
          <div
            className="fixed inset-0 bg-[var(--charcoal)]/55 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            {renderOrderInspector(selectedOrder, true)}
          </div>
        </div>
      )}
    </div>
  );
}
