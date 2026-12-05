import Link from "next/link";
import { notFound } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { SellerOrderItemControls } from "@/features/seller/seller-order-item-controls";
import { SellerShipmentControls } from "@/features/seller/seller-shipment-controls";
import { ApiError } from "@/lib/api";
import type { SellerOrderDetailDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase text-[var(--clay-strong)]">
            {order.orderNumber}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            Order Status: {order.orderStatus}
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Placed {formatEatDateTime(new Date(order.placedAt))} EAT · Payment:{" "}
            <strong>{order.paymentStatus}</strong>
          </p>
        </div>
        <Link
          href="/seller/orders"
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
        >
          Back to orders
        </Link>
      </div>

      {order.shipment && order.paymentStatus === "SUCCESS" && (
        <SellerShipmentControls
          shipmentId={order.shipment.id}
          currentStatus={order.shipment.status}
          existingTrackingRef={order.shipment.trackingRef}
        />
      )}

      {/* Seller Items & Forward-only Fulfilment Controls */}
      <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-4">
        <h2 className="text-lg font-bold text-[var(--charcoal)]">Your Items to Fulfil</h2>
        <div className="divide-y divide-[var(--sand)]">
          {order.items.map((item) => (
            <div key={item.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[var(--charcoal)]">{item.titleSnapshot}</p>
                  <p className="text-xs text-[var(--charcoal)]/70">
                    {etb(item.unitPriceMinor)} × {item.quantity} = {etb(item.lineTotalMinor)} ·
                    Platform fee: {etb(item.platformFeeMinor)}
                  </p>
                  {item.refundedMinor > 0 && (
                    <p className="text-xs text-[var(--danger)]">
                      Refunded: {etb(item.refundedMinor)}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-[var(--sand)] px-3 py-1 text-xs font-bold text-[var(--charcoal)]">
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

        <dl className="grid gap-2 border-t border-[var(--sand-dark)] pt-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-[var(--charcoal)]/65">Your Gross</dt>
            <dd className="font-semibold">{etb(order.sellerGrossMinor)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--charcoal)]/65">Refunded</dt>
            <dd className="font-semibold text-[var(--danger)]">{etb(order.sellerRefundedMinor)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--charcoal)]/65">Platform Fee</dt>
            <dd className="font-semibold">{etb(order.sellerFeeMinor)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--charcoal)]/65">Estimated Net</dt>
            <dd className="font-bold text-[var(--green-strong)]">{etb(order.sellerNetMinor)}</dd>
          </div>
        </dl>
      </section>

      {/* Delivery Destination & Shipment Event Log */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-2 text-sm">
          <h2 className="text-lg font-bold text-[var(--charcoal)]">Delivery Destination</h2>
          <p className="font-semibold">{order.shippingAddress.fullName}</p>
          <p>{order.shippingAddress.line1}</p>
          <p>
            {order.shippingAddress.subCity ? `${order.shippingAddress.subCity}, ` : ""}
            {order.shippingAddress.city}
          </p>
          <p className="text-[var(--charcoal)]/75">{order.shippingAddress.phone}</p>
          {order.customerNote && (
            <p className="mt-2 rounded-lg bg-[var(--sand)]/60 p-3 text-xs">
              <strong>Customer note:</strong> {order.customerNote}
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 space-y-3 text-sm">
          <h2 className="text-lg font-bold text-[var(--charcoal)]">Shipment Event History</h2>
          {order.shipment ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase text-[var(--clay)]">
                {order.shipment.method} · {order.shipment.status}
                {order.shipment.trackingRef ? ` · Ref: ${order.shipment.trackingRef}` : ""}
              </p>
              <ul className="space-y-1.5 text-xs text-[var(--charcoal)]/80">
                {order.shipment.events.map((ev) => (
                  <li key={ev.id}>
                    <strong>{ev.status}</strong> — {formatEatDateTime(new Date(ev.createdAt))} EAT
                    {ev.note ? ` (${ev.note})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-[var(--charcoal)]/70">No shipment log yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
