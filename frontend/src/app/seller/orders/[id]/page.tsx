import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, Package } from "lucide-react";

import { OrderTimeline } from "@/features/orders/order-timeline";

import { SellerOrderItemControls } from "@/features/seller/seller-order-item-controls";
import {
  SellerShipmentControls,
  ShipmentProgressStepper,
} from "@/features/seller/seller-shipment-controls";
import { ApiError } from "@/lib/api";
import type { SellerOrderDetailDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";

interface SellerOrderDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function SellerOrderDetailPage({ params }: SellerOrderDetailPageProps) {
  const { id } = await params;
  let order: SellerOrderDetailDto | null = null;
  try {
    order = await serverApiFetch<SellerOrderDetailDto>(`/api/v1/seller/orders/${id}`);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
      notFound();
    }
    throw err;
  }

  return (
    <div className="space-y-6">
      {/* Dossier Header */}
      <section className="enku-seller-window">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[var(--seller-info)]/22 px-3 py-0.5 font-mono text-xs font-bold uppercase text-[var(--seller-ink)]">
              {order.orderNumber}
            </span>
          </div>

          <Link
            href="/seller/orders"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-xs font-semibold text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
            <span>{t("seller.backToOrders")}</span>
          </Link>
        </div>

        <div className="space-y-4 p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
                {t("seller.orderStatusHeading", { status: order.orderStatus })}
              </h1>
              <p className="mt-1 text-xs text-[var(--seller-muted-text)]">
                Placed {formatEatDateTime(new Date(order.placedAt))} EAT · Payment:{" "}
                <strong className="text-[var(--seller-ink)]">{order.paymentStatus}</strong>
              </p>
            </div>

            <div className="rounded-2xl bg-[var(--seller-info)]/18 px-4 py-2.5 text-right">
              <p className="text-[11px] font-bold uppercase text-[var(--seller-ink)]">
                {t("seller.estimatedNetHeading")}
              </p>
              <p className="text-lg font-bold text-[var(--seller-ink)] tabular-nums">
                {etb(order.sellerNetMinor)}
              </p>
            </div>
          </div>

          {!order.shipment && <ShipmentProgressStepper status="PENDING" />}
        </div>
      </section>

      {order.shipment && order.paymentStatus === "SUCCESS" && (
        <SellerShipmentControls
          shipmentId={order.shipment.id}
          currentStatus={order.shipment.status}
          existingTrackingRef={order.shipment.trackingRef}
        />
      )}

      {/* Seller Items & Financial Waterfall */}
      <section className="enku-seller-window space-y-4 p-6">
        <div className="flex items-center gap-2">
          <Package className="h-5 w-5 text-[var(--seller-ink)]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[var(--seller-ink)]">{t("seller.itemsToFulfilHeading")}</h2>
        </div>

        <div className="divide-y divide-[var(--seller-border)]">
          {order.items.map((item) => (
            <div key={item.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[var(--seller-ink)]">{item.titleSnapshot}</p>
                  <p className="text-xs text-[var(--seller-muted-text)]">
                    {item.baseUnitPriceMinor != null && item.baseUnitPriceMinor !== item.unitPriceMinor
                      ? `Listing ${etb(item.unitPriceMinor)} (Base ${etb(item.baseUnitPriceMinor)})`
                      : etb(item.unitPriceMinor)}{" "}
                    × {item.quantity} = {etb(item.lineTotalMinor)} · Platform fee:{" "}
                    {etb(item.platformFeeMinor)}
                  </p>
                  {item.refundedMinor > 0 && (
                    <p className="text-xs font-medium text-[var(--danger)]">
                      Refunded: {etb(item.refundedMinor)}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-[var(--seller-accent)] px-3 py-1 text-xs font-bold text-[var(--seller-ink)]">
                  {item.status}
                </span>
              </div>

              {order.items.length > 1 && (
                <SellerOrderItemControls
                  orderId={order.orderId}
                  itemId={item.id}
                  currentStatus={item.status}
                />
              )}
            </div>
          ))}
        </div>

        <dl className="grid gap-3 border-t border-[var(--seller-border)] pt-4 text-sm sm:grid-cols-4">
          <div className="rounded-2xl bg-[var(--seller-bg)] p-3.5">
            <dt className="text-xs text-[var(--seller-muted-text)]">{t("seller.yourGrossLabel")}</dt>
            <dd className="mt-1 font-bold text-[var(--seller-ink)] tabular-nums">
              {etb(order.sellerGrossMinor)}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--seller-bg)] p-3.5">
            <dt className="text-xs text-[var(--seller-muted-text)]">{t("seller.refundedLabel")}</dt>
            <dd className="mt-1 font-bold text-[var(--danger)] tabular-nums">
              {etb(order.sellerRefundedMinor)}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--seller-bg)] p-3.5">
            <dt className="text-xs text-[var(--seller-muted-text)]">{t("seller.platformFeeLabel")}</dt>
            <dd className="mt-1 font-bold text-[var(--seller-ink)] tabular-nums">
              {etb(order.sellerFeeMinor)}
            </dd>
          </div>
          <div className="rounded-2xl bg-[var(--seller-info)]/18 p-3.5">
            <dt className="text-xs font-bold text-[var(--seller-ink)]">{t("seller.estimatedNetLabel")}</dt>
            <dd className="mt-1 font-bold text-[var(--seller-ink)] tabular-nums">
              {etb(order.sellerNetMinor)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Delivery Destination & Shipment Event Log */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="enku-seller-window space-y-2.5 p-6 text-sm text-[var(--seller-ink)]">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-[var(--seller-ink)]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[var(--seller-ink)]">{t("seller.deliveryDestHeading")}</h2>
          </div>
          <p className="font-semibold">{order.shippingAddress.fullName}</p>
          <p>{order.shippingAddress.line1}</p>
          <p>
            {order.shippingAddress.subCity ? `${order.shippingAddress.subCity}, ` : ""}
            {order.shippingAddress.city}
          </p>
          <p className="text-[var(--seller-muted-text)]">{order.shippingAddress.phone}</p>
          {order.customerNote && (
            <p className="mt-2 rounded-2xl bg-[var(--seller-accent)]/25 p-3.5 text-xs text-[var(--seller-ink)]">
              <strong>{t("seller.customerNoteLabel")}</strong> {order.customerNote}
            </p>
          )}
        </section>

        <OrderTimeline
          events={order.events}
          shipments={order.shipment ? [order.shipment] : []}
          variant="seller"
        />
      </div>
    </div>
  );
}
