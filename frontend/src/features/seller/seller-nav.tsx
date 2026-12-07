"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  LayoutGrid,
  MessageSquare,
  Package,
  ShoppingBag,
  Store,
  Wallet,
} from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface SellerNavCounts {
  pendingOrders?: number;
  openEnquiries?: number;
}

export const SELLER_NAV_ITEMS = [
  { href: "/seller", labelKey: "seller.navOverview" as const, icon: LayoutGrid, group: "daily" as const },
  { href: "/seller/orders", labelKey: "seller.navOrders" as const, icon: ShoppingBag, group: "daily" as const },
  { href: "/seller/products", labelKey: "seller.navProducts" as const, icon: Package, group: "daily" as const },
  { href: "/seller/enquiries", labelKey: "seller.navEnquiries" as const, icon: MessageSquare, group: "daily" as const },
  { href: "/seller/payouts", labelKey: "seller.navPayouts" as const, icon: Wallet, group: "studio" as const },
  { href: "/seller/performance", labelKey: "seller.navPerformance" as const, icon: Award, group: "studio" as const },
  { href: "/seller/shop", labelKey: "seller.navShop" as const, icon: Store, group: "studio" as const },
] as const;

export const SELLER_NAV_GROUPS = [
  {
    id: "daily" as const,
    labelKey: "seller.navGroupDaily" as const,
    items: SELLER_NAV_ITEMS.filter((item) => item.group === "daily"),
  },
  {
    id: "studio" as const,
    labelKey: "seller.navGroupStudio" as const,
    items: SELLER_NAV_ITEMS.filter((item) => item.group === "studio"),
  },
] as const;

export function isSellerNavActive(href: string, pathname: string): boolean {
  if (href === "/seller") {
    return pathname === "/seller";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function getBadgeForHref(
  href: string,
  counts?: SellerNavCounts
): { value: number; tone: "info" | "accent" } | null {
  if (!counts) return null;
  if (href === "/seller/orders" && (counts.pendingOrders ?? 0) > 0) {
    return { value: counts.pendingOrders ?? 0, tone: "info" };
  }
  if (href === "/seller/enquiries" && (counts.openEnquiries ?? 0) > 0) {
    return { value: counts.openEnquiries ?? 0, tone: "accent" };
  }
  return null;
}

export function SellerNav({
  counts,
  onNavigate,
}: {
  counts?: SellerNavCounts;
  onNavigate?: () => void;
}) {
  const pathname = usePathname() ?? "/seller";
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const effectivePath = optimisticHref ?? pathname;

  return (
    <nav aria-label="Seller Studio sections" className="space-y-5">
      {SELLER_NAV_GROUPS.map((group) => (
        <div key={group.id} className="space-y-1.5">
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--seller-muted-text)]">
            {t(group.labelKey)}
          </p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const isActive = isSellerNavActive(item.href, effectivePath);
              const Icon = item.icon;
              const badge = getBadgeForHref(item.href, counts);

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => {
                      setOptimisticHref(item.href);
                      onNavigate?.();
                    }}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "group flex min-h-11 items-center gap-3 rounded-full px-3.5 text-sm transition-colors",
                      isActive
                        ? "bg-[var(--seller-ink)] font-semibold text-white shadow-xs"
                        : "font-medium text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive
                          ? "text-[var(--seller-accent)]"
                          : "text-[var(--seller-muted-text)] group-hover:text-[var(--seller-ink)]"
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                    {badge ? (
                      <span
                        className={cn(
                          "inline-flex min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none text-[var(--seller-ink)] tabular-nums",
                          badge.tone === "accent"
                            ? "bg-[var(--seller-accent)]"
                            : "bg-[var(--seller-info)]"
                        )}
                      >
                        {badge.value > 99 ? "99+" : badge.value}
                      </span>
                    ) : isActive ? (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--seller-accent)]"
                        aria-hidden="true"
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
