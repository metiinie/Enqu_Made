import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Check, Truck } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { CancelOrderButton } from "@/features/orders/cancel-order-button";
import {
  computeOrderProgress,
  ORDER_LIFECYCLE_STEPS,
} from "@/features/orders/order-progress";
import { RequestRefundForm } from "@/features/orders/request-refund-form";
import { OrderItemReviewForm } from "@/features/reviews/order-item-review-form";
import { ApiError } from "@/lib/api";
import type { OrderDetailDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { getServerSessionUser, serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

interface OrderDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function AccountOrderDetailPage({ params }: OrderDetailPageProps) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=%2Faccount%2Forders");
  }

  const { id } = await params;
  let order: OrderDetailDto | null = null;
  try {
    order = await serverApiFetch<OrderDetailDto>(`/api/v1/account/orders/${id}`);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
      notFound();
    }
    throw err;
  }

  const isPaidOrder = order.paymentStatus === "SUCCESS";
  const isTerminalNegative =
    order.status === "CANCELLED" || order.status === "FAILED" || order.status === "EXPIRED";
  const progress = computeOrderProgress(order);
  const { activeStepIdx, allActiveDelivered } = progress;
  const hasInProgressItems =
    isPaidOrder &&
    order.items.some(
      (i) => i.status === "ACCEPTED" || i.status === "PREPARING" || i.status === "DISPATCHED"
    );

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase text-[var(--clay-strong)]">
            {order.orderNumber}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {order.status} · {etb(order.totalMinor)}
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Placed {formatEatDateTime(new Date(order.placedAt))} EAT · Payment:{" "}
            <strong>{order.paymentStatus}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {order.status === "PENDING_PAYMENT" && order.txRef && (
            <Link
              href={`/checkout/result?txRef=${encodeURIComponent(order.txRef)}&provider=mock`}
              className={cn(buttonVariants({ variant: "primary", size: "sm" }))}
            >
              Complete payment
            </Link>
          )}
          {(order.status === "PENDING_PAYMENT" ||
            (order.status === "PAID" &&
              order.shipments.every((sh) => sh.status === "PENDING"))) && (
            <CancelOrderButton orderId={order.id} isPaid={order.status === "PAID"} />
          )}
          <Link
            href="/account/orders"
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
          >
            {t("orders.title")}
          </Link>
        </div>
      </div>

      {/* Order Lifecycle Progress Bar */}
      {!isTerminalNegative && (
        <section
          aria-label={t("orders.progressHeading")}
          className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--muted)]">
              {t("orders.progressHeading")}
            </h2>
            {progress.isMultiSeller && progress.activeShipmentsCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sand)] px-3 py-1 text-xs font-semibold text-[var(--charcoal)]">
                <Truck className="h-3.5 w-3.5 text-[var(--clay-strong)]" aria-hidden="true" />
                <span>
                  {t("orders.multiShipmentSummary", {
                    delivered: progress.deliveredShipmentsCount,
                    total: progress.activeShipmentsCount,
                  })}
                </span>
              </span>
            )}
          </div>

          <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
            {ORDER_LIFECYCLE_STEPS.map((label, idx) => {
              const done =
                idx < activeStepIdx || order.status === "COMPLETED" || allActiveDelivered;
              const current =
                idx === activeStepIdx && order.status !== "COMPLETED" && !allActiveDelivered;
              return (
                <li key={label} className="flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                      done
                        ? "bg-[var(--green)] text-white"
                        : current
                          ? "bg-[var(--forest)] text-white"
                          : "bg-[var(--sand)] text-[var(--muted)]"
                    )}
                    aria-hidden="true"
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                  </span>
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      current
                        ? "text-[var(--charcoal)]"
                        : done
                          ? "text-[var(--green-strong)]"
                          : "text-[var(--muted)]"
                    )}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          {progress.isMultiSeller && (
            <div className="space-y-2.5 border-t border-[var(--sand)] pt-3.5">
              <p className="text-xs font-semibold text-[var(--muted)]">
                {t("orders.multiShipmentNote")}
              </p>
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {progress.shipments.map((sh) => {
                  const filledBars = sh.isCancelled ? 0 : Math.max(0, sh.stageRank - 1);
                  return (
                    <li
                      key={sh.shipmentId}
                      className="rounded-xl border border-[var(--sand-dark)]/75 bg-[var(--offwhite)]/80 p-3 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {sh.sellerSlug ? (
                          <Link
                            href={`/artisans/${sh.sellerSlug}`}
                            className="font-semibold text-[var(--charcoal)] hover:text-[var(--clay-strong)] hover:underline"
                          >
                            {sh.sellerShopName}
                          </Link>
                        ) : (
                          <span className="font-semibold text-[var(--charcoal)]">
                            {sh.sellerShopName}
                          </span>
                        )}
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                            sh.isCancelled
                              ? "bg-[var(--danger)]/12 text-[var(--danger)]"
                              : sh.isDelivered
                                ? "bg-[var(--green)] text-white"
                                : sh.stageRank >= 2
                                  ? "bg-[var(--forest)]/12 text-[var(--forest)]"
                                  : "bg-[var(--sand)] text-[var(--charcoal)]"
                          )}
                        >
                          {sh.statusLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                        {[1, 2, 3, 4].map((segment) => (
                          <span
                            key={segment}
                            className={cn(
                              "h-1.5 rounded-full",
                              sh.isCancelled
                                ? "bg-[var(--danger)]/25"
                                : segment <= filledBars
                                  ? sh.isDelivered
                                    ? "bg-[var(--green)]"
                                    : "bg-[var(--forest)]"
                                  : "bg-[var(--sand-dark)]"
                            )}
                          />
                        ))}
                      </div>

                      {sh.trackingRef && (
                        <p className="font-mono text-[11px] text-[var(--muted)]">
                          Ref: {sh.trackingRef}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Items */}
      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">Order Items</h2>
        <ul className="divide-y divide-[var(--sand)]">
          {order.items.map((item) => {
            const openRefundTotal = (order.refunds ?? [])
              .filter(
                (r) =>
                  r.orderItemId === item.id &&
                  (r.status === "REQUESTED" ||
                    r.status === "APPROVED" ||
                    r.status === "PENDING_MANUAL")
              )
              .reduce((acc, r) => acc + r.amountMinor, 0);
            const remainingRefundable = item.lineTotalMinor - item.refundedMinor - openRefundTotal;

            return (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[var(--charcoal)]">{item.titleSnapshot}</p>
                    <p className="text-xs text-[var(--muted)]">
                      <Link href={`/artisans/${item.sellerSlug}`} className="hover:underline">
                        {item.sellerShopName}
                      </Link>{" "}
                      · {etb(item.unitPriceMinor)} × {item.quantity}
                    </p>
                    {item.refundedMinor > 0 && (
                      <p className="text-xs text-[var(--danger)]">
                        Refunded: {etb(item.refundedMinor)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                      {item.status}
                    </span>
                    <p className="text-sm font-bold tabular-nums text-[var(--charcoal)]">
                      {etb(item.lineTotalMinor)}
                    </p>
                  </div>
                </div>

                {isPaidOrder && item.status === "DELIVERED" && (
                  <OrderItemReviewForm
                    orderItemId={item.id}
                    existingReviewId={item.reviewId}
                    initialProductStars={item.reviewProductStars}
                    initialSellerStars={item.reviewSellerStars}
                    initialBody={item.reviewBody}
                  />
                )}

                {/* Per BUSINESS_RULES.md §13, post-delivery refund requests apply to DELIVERED items */}
                {isPaidOrder && item.status === "DELIVERED" && remainingRefundable > 0 && (
                  <RequestRefundForm
                    orderId={order.id}
                    orderItemId={item.id}
                    maxRefundableMinor={remainingRefundable}
                  />
                )}
              </li>
            );
          })}
        </ul>

        {hasInProgressItems && (
          <p className="rounded-lg bg-[var(--sand)]/50 p-3 text-xs text-[var(--muted)]">
            {t("orders.inProgressSupportNote")}
          </p>
        )}

        <dl className="space-y-1 border-t border-[var(--sand-dark)] pt-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-[var(--muted)]">{t("cart.subtotalLabel")}</dt>
            <dd className="tabular-nums">{etb(order.subtotalMinor)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[var(--muted)]">Delivery</dt>
            <dd className="tabular-nums">{etb(order.deliveryFeeMinor)}</dd>
          </div>
          <div className="flex justify-between text-base font-bold text-[var(--charcoal)]">
            <dt>Total</dt>
            <dd className="tabular-nums">{etb(order.totalMinor)}</dd>
          </div>
        </dl>
      </section>

      {/* Refund History if any */}
      {order.refunds && order.refunds.length > 0 && (
        <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3 text-sm">
          <h2 className="text-lg font-bold text-[var(--charcoal)]">Refund Requests</h2>
          <ul className="space-y-2">
            {order.refunds.map((rf) => (
              <li
                key={rf.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--sand)]/40 p-3"
              >
                <div>
                  <p className="font-semibold text-[var(--charcoal)]">{etb(rf.amountMinor)}</p>
                  <p className="text-xs text-[var(--muted)]">{rf.reason}</p>
                </div>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold">
                  {rf.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Shipping Address & Shipment History */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-2 text-sm">
          <h2 className="text-lg font-bold text-[var(--charcoal)]">Delivery Address</h2>
          <p className="font-semibold">{order.shippingAddress.fullName}</p>
          <p>{order.shippingAddress.line1}</p>
          <p>
            {order.shippingAddress.subCity ? `${order.shippingAddress.subCity}, ` : ""}
            {order.shippingAddress.city}
          </p>
          <p className="text-[var(--muted)]">{order.shippingAddress.phone}</p>
        </section>

        <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3 text-sm">
          <h2 className="text-lg font-bold text-[var(--charcoal)]">
            {t("orders.timelineHeading")}
          </h2>
          {order.events && order.events.length > 0 ? (
            <ol className="space-y-2 text-xs text-[var(--charcoal)]">
              {order.events.map((ev) => (
                <li key={ev.id} className="border-l-2 border-[var(--sand-dark)] pl-3 py-0.5">
                  <p className="font-semibold">
                    {ev.toStatus ?? ev.type}
                    {ev.actorRole ? ` · ${ev.actorRole}` : ""}
                  </p>
                  <p className="text-[var(--muted)]">
                    {formatEatDateTime(new Date(ev.createdAt))} EAT
                  </p>
                  {ev.note && <p className="mt-0.5 text-[var(--charcoal)]/85">{ev.note}</p>}
                </li>
              ))}
            </ol>
          ) : (
            order.shipments.map((sh) => (
              <div
                key={sh.id}
                className="space-y-2 border-b border-[var(--sand)] pb-3 last:border-0"
              >
                <p className="text-xs font-semibold uppercase text-[var(--clay-strong)]">
                  Shipment ({sh.method}) · {sh.status}
                  {sh.trackingRef ? ` · Ref: ${sh.trackingRef}` : ""}
                </p>
                <ul className="space-y-1 text-xs text-[var(--charcoal)]/80">
                  {sh.events.map((ev) => (
                    <li key={ev.id}>
                      <strong>{ev.status}</strong> — {formatEatDateTime(new Date(ev.createdAt))} EAT
                      {ev.note ? ` (${ev.note})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
