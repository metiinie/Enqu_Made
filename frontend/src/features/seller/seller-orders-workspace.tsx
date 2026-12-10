"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Clock,
  MapPin,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
} from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { OrderTimeline } from "@/features/orders/order-timeline";
import {
  SellerShipmentControls,
  ShipmentProgressStepper,
} from "@/features/seller/seller-shipment-controls";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  SellerOrderDetailDto,
  SellerOrderSummaryDto,
  ShipmentStatus,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

type OrderFilterKey = "ALL" | "ACTION" | "TRANSIT" | "DELIVERED" | "CANCELLED";

function effectiveStatus(ord: SellerOrderSummaryDto): string {
  return (ord.shipmentStatus ?? ord.orderStatus).toUpperCase();
}

function isActionNeeded(ord: SellerOrderSummaryDto): boolean {
  const s = effectiveStatus(ord);
  return s === "PENDING" || s === "ACCEPTED" || s === "PREPARING" || s === "PAID";
}

function isInTransit(ord: SellerOrderSummaryDto): boolean {
  return effectiveStatus(ord) === "DISPATCHED";
}

function isDelivered(ord: SellerOrderSummaryDto): boolean {
  const s = effectiveStatus(ord);
  return s === "DELIVERED" || s === "COMPLETED";
}

function isCancelled(ord: SellerOrderSummaryDto): boolean {
  const s = effectiveStatus(ord);
  return s === "CANCELLED" || s === "FAILED" || s === "EXPIRED";
}

function progressFraction(status: string): number {
  switch (status.toUpperCase()) {
    case "PENDING":
    case "PAID":
      return 1;
    case "ACCEPTED":
      return 2;
    case "PREPARING":
      return 2;
    case "DISPATCHED":
      return 3;
    case "DELIVERED":
    case "COMPLETED":
      return 4;
    default:
      return 0;
  }
}

function statusPillClasses(status: string): string {
  const s = status.toUpperCase();
  if (s === "DELIVERED" || s === "COMPLETED") {
    return "bg-[var(--seller-ink)] text-white";
  }
  if (s === "DISPATCHED") {
    return "bg-[var(--seller-info)]/25 text-[var(--seller-ink)]";
  }
  if (s === "CANCELLED" || s === "FAILED") {
    return "bg-[var(--danger)]/15 text-[var(--danger)]";
  }
  return "bg-[var(--seller-accent)] text-[var(--seller-ink)]";
}

export function SellerOrdersWorkspace({
  initialOrders,
}: {
  initialOrders: SellerOrderSummaryDto[];
}) {
  const [orders, setOrders] = useState<SellerOrderSummaryDto[]>(initialOrders);
  const [filter, setFilter] = useState<OrderFilterKey>("ALL");
  const [query, setQuery] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    initialOrders[0]?.orderId ?? null
  );
  const [detail, setDetail] = useState<SellerOrderDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [refreshingList, setRefreshingList] = useState(false);

  const counts = useMemo(() => {
    const action = orders.filter(isActionNeeded).length;
    const transit = orders.filter(isInTransit).length;
    const delivered = orders.filter(isDelivered).length;
    const cancelled = orders.filter(isCancelled).length;
    const netTotalMinor = orders.reduce((acc, ord) => acc + ord.sellerNetMinor, 0);
    return { action, transit, delivered, cancelled, netTotalMinor };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((ord) => {
      if (filter === "ACTION" && !isActionNeeded(ord)) return false;
      if (filter === "TRANSIT" && !isInTransit(ord)) return false;
      if (filter === "DELIVERED" && !isDelivered(ord)) return false;
      if (filter === "CANCELLED" && !isCancelled(ord)) return false;
      if (q) {
        const hay = `${ord.orderNumber} ${ord.shipmentStatus ?? ""} ${ord.orderStatus}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filter, orders, query]);

  const selectedSummary = useMemo(() => {
    if (!selectedOrderId) return filteredOrders[0] ?? null;
    return (
      filteredOrders.find((o) => o.orderId === selectedOrderId) ?? filteredOrders[0] ?? null
    );
  }, [filteredOrders, selectedOrderId]);

  const activeOrderId = selectedSummary?.orderId ?? null;

  const loadOrderDetail = useCallback(async (orderId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const data = await apiFetch<SellerOrderDetailDto>(`/api/v1/seller/orders/${orderId}`);
      setDetail(data);
    } catch (err) {
      setDetail(null);
      setDetailError(
        err instanceof ApiError ? err.message : "Could not load full order details."
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const refreshQueue = useCallback(async () => {
    setRefreshingList(true);
    try {
      const latest = await apiFetch<SellerOrderSummaryDto[]>("/api/v1/seller/orders");
      setOrders(latest);
      if (activeOrderId) {
        void loadOrderDetail(activeOrderId);
      }
    } catch {
      // Keep existing SSR list if background refresh fails
    } finally {
      setRefreshingList(false);
    }
  }, [activeOrderId, loadOrderDetail]);

  useEffect(() => {
    if (!activeOrderId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    void loadOrderDetail(activeOrderId);
  }, [activeOrderId, loadOrderDetail]);

  const filterTabs: Array<{ key: OrderFilterKey; label: string; count: number }> = [
    { key: "ALL", label: "All orders", count: orders.length },
    { key: "ACTION", label: "Needs action", count: counts.action },
    { key: "TRANSIT", label: "In transit", count: counts.transit },
    { key: "DELIVERED", label: "Delivered", count: counts.delivered },
    { key: "CANCELLED", label: "Cancelled", count: counts.cancelled },
  ];

  return (
    <div className="space-y-6">
      {/* Studio Fulfilment Header + Static Pipeline Summary */}
      <section className="enku-seller-window enku-stage enku-seller-stage">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <span className="text-xs font-bold text-[var(--seller-ink)]">
              Fulfilment Studio Desk · Africa/Addis_Ababa
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Badge tone="warning">{counts.action} active</Badge>
            <button
              type="button"
              onClick={() => void refreshQueue()}
              disabled={refreshingList}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3 text-[11px] font-semibold text-[var(--seller-ink)] hover:bg-[var(--seller-bg)] disabled:opacity-50"
            >
              <RefreshCw
                className={cn("h-3 w-3 text-[var(--seller-muted)]", refreshingList && "animate-spin")}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="grid items-center gap-6 p-5 sm:p-7 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
                {t("seller.ordersTitle")}
              </h1>
              <p className="mt-1 text-sm text-[var(--seller-muted-text)]">
                {t("seller.ordersSubtitle")}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
                  Action
                </p>
                <p className="mt-1 text-xl font-bold text-[var(--seller-ink)] tabular-nums">
                  {counts.action}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
                  Transit
                </p>
                <p className="mt-1 text-xl font-bold text-[var(--seller-ink)] tabular-nums">
                  {counts.transit}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--seller-muted-text)]">
                  Delivered
                </p>
                <p className="mt-1 text-xl font-bold text-[var(--seller-ink)] tabular-nums">
                  {counts.delivered}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-info)]/18 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--seller-ink)]">
                  Queue Net
                </p>
                <p className="mt-1 truncate text-base font-bold text-[var(--seller-ink)] tabular-nums">
                  {etb(counts.netTotalMinor)}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--seller-muted-text)]">
                Shipment Pipeline
              </p>
              <span className="rounded-full bg-[var(--seller-surface)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--seller-ink)] tabular-nums">
                {orders.length} order(s)
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                <p className="text-[11px] font-semibold text-[var(--seller-muted-text)]">Action</p>
                <p className="mt-1 text-lg font-bold text-[var(--seller-ink)] tabular-nums">
                  {counts.action}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3">
                <p className="text-[11px] font-semibold text-[var(--seller-muted-text)]">Dispatched</p>
                <p className="mt-1 text-lg font-bold text-[var(--seller-ink)] tabular-nums">
                  {counts.transit}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--seller-border)] bg-[var(--seller-ink)] p-3 text-white">
                <p className="text-[11px] font-semibold text-white/75">Delivered</p>
                <p className="mt-1 text-lg font-bold text-[var(--seller-accent)] tabular-nums">
                  {counts.delivered}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--seller-muted-text)]">
              Forward-only transitions: Accept → Preparing → Dispatched → Delivered.
            </p>
          </div>
        </div>
      </section>

      {orders.length === 0 ? (
        <div className="enku-seller-window p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--seller-bg)] text-[var(--seller-muted)]">
            <ShoppingBag className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm text-[var(--seller-muted-text)]">{t("seller.ordersEmpty")}</p>
        </div>
      ) : (
        <>
          {/* Pinterest-style Filter Pills & Search */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {filterTabs.map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(tab.key)}
                    className={cn(
                      "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-xs font-bold transition-colors",
                      active
                        ? "border-[var(--seller-accent)] bg-[var(--seller-accent)] text-[var(--seller-ink)] shadow-xs"
                        : "border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                        active
                          ? "bg-[var(--seller-ink)] text-white"
                          : "bg-[var(--seller-bg)] text-[var(--seller-muted-text)]"
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--seller-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search orders by order number or status"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search EM-2026..."
                className="h-11 w-full rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] pr-4 pl-10 text-xs text-[var(--seller-ink)] placeholder:text-[var(--seller-muted-text)] focus:border-[var(--seller-ink)] focus-visible:outline-[var(--focus)]"
              />
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="enku-seller-window p-10 text-center">
              <p className="text-sm text-[var(--seller-muted-text)]">
                No orders match your current filter.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_430px]">
              {/* Left Column: Tactile Fulfilment Cards */}
              <ul className="space-y-3" aria-label="Seller customer orders">
                {filteredOrders.map((ord) => {
                  const statusLabel = ord.shipmentStatus ?? ord.orderStatus;
                  const isSelected = activeOrderId === ord.orderId;
                  const stepFilled = progressFraction(statusLabel);

                  return (
                    <li key={ord.orderId}>
                      <article
                        className={cn(
                          "rounded-2xl border bg-[var(--seller-surface)] p-4 transition-all sm:p-5",
                          isSelected
                            ? "border-[var(--seller-ink)] ring-1 ring-[var(--seller-ink)]"
                            : "border-[var(--seller-border)] hover:border-[var(--seller-muted)]"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-[var(--seller-info)]/22 px-3 py-1 font-mono text-xs font-bold text-[var(--seller-ink)]">
                              {ord.orderNumber}
                            </span>
                            <span
                              className={cn(
                                "rounded-full px-3 py-0.5 text-[11px] font-bold",
                                statusPillClasses(statusLabel)
                              )}
                            >
                              {statusLabel}
                            </span>
                          </div>

                          <span className="inline-flex items-center gap-1 text-xs text-[var(--seller-muted-text)]">
                            <Clock
                              className="h-3.5 w-3.5 text-[var(--seller-muted)]"
                              aria-hidden="true"
                            />
                            {formatEatDateTime(new Date(ord.placedAt))} EAT
                          </span>
                        </div>

                        {/* 4-segment mini pipeline bar */}
                        <div className="mt-3.5 grid grid-cols-4 gap-1.5" aria-hidden="true">
                          {[1, 2, 3, 4].map((step) => (
                            <span
                              key={step}
                              className={cn(
                                "h-1.5 rounded-full",
                                step <= stepFilled
                                  ? step === stepFilled && stepFilled < 4
                                    ? "bg-[var(--seller-accent)]"
                                    : "bg-[var(--seller-ink)]"
                                  : "bg-[var(--seller-border)]"
                              )}
                            />
                          ))}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--seller-border)] pt-3.5">
                          <div className="flex flex-wrap items-baseline gap-3">
                            <div>
                              <p className="text-[11px] font-semibold uppercase text-[var(--seller-muted-text)]">
                                Est. Net
                              </p>
                              <p className="text-base font-bold text-[var(--seller-ink)] tabular-nums">
                                {etb(ord.sellerNetMinor)}
                              </p>
                            </div>
                            <div className="text-xs text-[var(--seller-muted-text)] tabular-nums">
                              Gross {etb(ord.sellerGrossMinor)} · {ord.sellerItemCount} unit(s)
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedOrderId(ord.orderId)}
                              className={cn(
                                "hidden min-h-10 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors xl:inline-flex",
                                isSelected
                                  ? "border-[var(--seller-ink)] bg-[var(--seller-ink)] text-white"
                                  : "border-[var(--seller-border)] bg-[var(--seller-bg)] text-[var(--seller-ink)] hover:bg-[var(--seller-border)]/50"
                              )}
                            >
                              {isSelected ? "Inspecting" : "Quick inspect"}
                            </button>

                            <Link
                              href={`/seller/orders/${ord.orderId}`}
                              className="inline-flex min-h-10 items-center gap-1 rounded-full bg-[var(--seller-ink)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                            >
                              <span>Manage</span>
                              <ArrowUpRight
                                className="h-3.5 w-3.5 text-[var(--seller-accent)]"
                                aria-hidden="true"
                              />
                            </Link>
                          </div>
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>

              {/* Right Column: Live Fulfilment Inspector (Desktop xl+) */}
              <aside
                aria-label="Selected order quick inspector"
                className="hidden xl:block"
              >
                {selectedSummary && (
                  <div className="enku-seller-window sticky top-24 overflow-hidden">
                    <div className="enku-seller-window__chrome">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--seller-ink)]">
                          {selectedSummary.orderNumber}
                        </span>
                      </div>
                      <Link
                        href={`/seller/orders/${selectedSummary.orderId}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--seller-info-text)] hover:underline"
                      >
                        <span>Full dossier</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>

                    <div className="max-h-[calc(100vh-180px)] space-y-4 overflow-y-auto p-5">
                      {detailLoading ? (
                        <div className="space-y-3" aria-busy="true">
                          <div className="h-20 animate-pulse rounded-2xl bg-[var(--seller-bg)]" />
                          <div className="h-28 animate-pulse rounded-2xl bg-[var(--seller-bg)]" />
                        </div>
                      ) : detailError ? (
                        <div className="space-y-4">
                          <ShipmentProgressStepper
                            status={
                              ((selectedSummary.shipmentStatus ??
                                selectedSummary.orderStatus) as ShipmentStatus) || "PENDING"
                            }
                          />
                          <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)] p-4 text-xs text-[var(--seller-muted-text)] space-y-2">
                            <p className="font-semibold text-[var(--seller-ink)]">
                              Summary preview
                            </p>
                            <p>
                              {selectedSummary.sellerItemCount} unit(s) · Net{" "}
                              {etb(selectedSummary.sellerNetMinor)} (Gross{" "}
                              {etb(selectedSummary.sellerGrossMinor)})
                            </p>
                            <p className="text-[11px]">{detailError}</p>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => void loadOrderDetail(selectedSummary.orderId)}
                              >
                                Retry inspector
                              </Button>
                              <Link
                                href={`/seller/orders/${selectedSummary.orderId}`}
                                className="inline-flex min-h-10 items-center rounded-full bg-[var(--seller-ink)] px-4 text-xs font-semibold text-white"
                              >
                                Open full order
                              </Link>
                            </div>
                          </div>
                        </div>
                      ) : detail ? (
                        <>
                          {detail.shipment && detail.paymentStatus === "SUCCESS" ? (
                            <SellerShipmentControls
                              shipmentId={detail.shipment.id}
                              currentStatus={detail.shipment.status}
                              existingTrackingRef={detail.shipment.trackingRef}
                              onUpdated={() => void refreshQueue()}
                              compact
                            />
                          ) : (
                            <ShipmentProgressStepper
                              status={detail.shipment?.status ?? "PENDING"}
                            />
                          )}

                          {/* Line Items */}
                          <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/55 p-4 space-y-2.5">
                            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]">
                              <Package className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                              Items ({detail.items.length})
                            </p>
                            <ul className="divide-y divide-[var(--seller-border)] text-xs">
                              {detail.items.map((item) => (
                                <li
                                  key={item.id}
                                  className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0"
                                >
                                  <div className="min-w-0">
                                    <p className="font-bold text-[var(--seller-ink)]">
                                      {item.titleSnapshot}
                                    </p>
                                    <p className="text-[var(--seller-muted-text)]">
                                      {item.baseUnitPriceMinor != null &&
                                      item.baseUnitPriceMinor !== item.unitPriceMinor
                                        ? `${etb(item.unitPriceMinor)} (Base ${etb(item.baseUnitPriceMinor)})`
                                        : etb(item.unitPriceMinor)}{" "}
                                      × {item.quantity}
                                    </p>
                                  </div>
                                  <span className="shrink-0 font-bold text-[var(--seller-ink)] tabular-nums">
                                    {etb(item.lineTotalMinor)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <div className="flex items-center justify-between border-t border-[var(--seller-border)] pt-2 text-xs">
                              <span className="font-semibold text-[var(--seller-muted-text)]">
                                Est. Seller Net
                              </span>
                              <span className="rounded-full bg-[var(--seller-info)]/22 px-2.5 py-0.5 font-bold text-[var(--seller-ink)] tabular-nums">
                                {etb(detail.sellerNetMinor)}
                              </span>
                            </div>
                          </div>

                          {/* Destination */}
                          <div className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-4 text-xs space-y-1">
                            <p className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[var(--seller-ink)]">
                              <MapPin className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                              Delivery Destination
                            </p>
                            <p className="font-semibold text-[var(--seller-ink)] pt-1">
                              {detail.shippingAddress.fullName}
                            </p>
                            <p className="text-[var(--seller-muted-text)]">
                              {detail.shippingAddress.line1},{" "}
                              {detail.shippingAddress.subCity
                                ? `${detail.shippingAddress.subCity}, `
                                : ""}
                              {detail.shippingAddress.city}
                            </p>
                            <p className="text-[var(--seller-muted-text)]">
                              {detail.shippingAddress.phone}
                            </p>
                            {detail.customerNote && (
                              <p className="mt-2 rounded-xl bg-[var(--seller-accent)]/25 p-2.5 text-[var(--seller-ink)]">
                                <strong>Note:</strong> {detail.customerNote}
                              </p>
                            )}
                          </div>

                          {/* Order Activity Timeline */}
                          <OrderTimeline
                            events={detail.events}
                            shipments={detail.shipment ? [detail.shipment] : []}
                            variant="seller"
                          />
                        </>
                      ) : null}
                    </div>
                  </div>
                )}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}
