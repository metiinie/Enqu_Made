import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { SellerOrderSummaryDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function SellerOrdersPage() {
  const orders = await serverApiFetch<SellerOrderSummaryDto[]>("/api/v1/seller/orders");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("seller.ordersTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("seller.ordersSubtitle")}</p>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-8 text-center">
          <p className="text-sm text-[var(--charcoal)]/75">{t("seller.ordersEmpty")}</p>
        </div>
      ) : (
        <>
          {/* Mobile stacked cards */}
          <div className="space-y-3 md:hidden">
            {orders.map((ord) => (
              <article
                key={ord.orderId}
                className="rounded-2xl border border-[var(--sand-dark)] bg-white p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--clay-strong)]">
                    {ord.orderNumber}
                  </span>
                  <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                    {ord.shipmentStatus ?? ord.orderStatus}
                  </span>
                </div>
                <p className="text-xs text-[var(--charcoal)]/70">
                  {formatEatDateTime(new Date(ord.placedAt))} EAT · {ord.sellerItemCount} unit(s)
                </p>
                <div className="flex items-center justify-between pt-2">
                  <div>
                    <p className="text-sm font-bold text-[var(--charcoal)]">
                      Net: {etb(ord.sellerNetMinor)}
                    </p>
                    <p className="text-xs text-[var(--charcoal)]/65">
                      Gross {etb(ord.sellerGrossMinor)}
                    </p>
                  </div>
                  <Link
                    href={`/seller/orders/${ord.orderId}`}
                    className={cn(buttonVariants({ variant: "primary", size: "sm" }))}
                  >
                    Manage order
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--sand-dark)] bg-[var(--sand)]/50 text-xs uppercase text-[var(--charcoal)]/75">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Placed (EAT)</th>
                  <th className="px-4 py-3">Units</th>
                  <th className="px-4 py-3">Gross / Est. Net</th>
                  <th className="px-4 py-3">Shipment</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sand)]">
                {orders.map((ord) => (
                  <tr key={ord.orderId}>
                    <td className="px-4 py-3 font-mono text-xs font-bold text-[var(--clay-strong)]">
                      {ord.orderNumber}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--charcoal)]/80">
                      {formatEatDateTime(new Date(ord.placedAt))}
                    </td>
                    <td className="px-4 py-3">{ord.sellerItemCount}</td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[var(--charcoal)]">
                        {etb(ord.sellerGrossMinor)}
                      </span>{" "}
                      <span className="text-xs text-[var(--green-strong)]">
                        (Net {etb(ord.sellerNetMinor)})
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold">
                        {ord.shipmentStatus ?? ord.orderStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/seller/orders/${ord.orderId}`}
                        className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
