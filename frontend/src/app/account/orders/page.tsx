import Link from "next/link";
import { redirect } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import type { OrderSummaryDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { getServerSessionUser, serverApiFetch } from "@/lib/server-api";
import { cn } from "@/lib/utils";

export default async function AccountOrdersPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect("/login?next=%2Faccount%2Forders");
  }

  let orders: OrderSummaryDto[] = [];
  let loadError: string | null = null;
  try {
    orders = await serverApiFetch<OrderSummaryDto[]>("/api/v1/account/orders");
  } catch (err) {
    loadError = err instanceof Error ? err.message : "Failed to load orders.";
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("nav.account")}
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold text-[var(--forest)] sm:text-4xl">
            {t("orders.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("orders.subtitle")}</p>
        </div>
        <Link href="/account" className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}>
          {t("nav.account")}
        </Link>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-6 text-sm text-[var(--danger)]"
        >
          {t("common.errorPrefix")} {loadError}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-10 text-center space-y-4">
          <p className="text-sm text-[var(--charcoal)]/75">{t("orders.empty")}</p>
          <Link href="/shop" className={cn(buttonVariants({ variant: "primary" }))}>
            {t("home.exploreShop")}
          </Link>
        </div>
      ) : (
        <ul className="space-y-4">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-col gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-mono text-sm font-bold text-[var(--charcoal)]">
                    {order.orderNumber}
                  </p>
                  <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]">
                    {order.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--charcoal)]/70">
                  {formatEatDateTime(new Date(order.placedAt))} EAT · {order.itemCount} item(s)
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <p className="text-base font-bold text-[var(--charcoal)]">
                  {etb(order.totalMinor)}
                </p>
                <Link
                  href={`/account/orders/${order.id}`}
                  className={cn(buttonVariants({ variant: "secondary", size: "sm" }))}
                >
                  {t("orders.viewOrder")}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
