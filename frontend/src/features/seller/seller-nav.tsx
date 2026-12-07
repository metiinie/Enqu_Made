"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  LayoutGrid,
  MessageSquare,
  Package,
  PlusCircle,
  ShoppingBag,
  Store,
  Wallet,
} from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const SELLER_NAV_ITEMS = [
  { href: "/seller", labelKey: "seller.navOverview" as const, icon: LayoutGrid },
  { href: "/seller/products", labelKey: "seller.navProducts" as const, icon: Package },
  { href: "/seller/products/new", labelKey: "seller.navNewProduct" as const, icon: PlusCircle },
  { href: "/seller/orders", labelKey: "seller.navOrders" as const, icon: ShoppingBag },
  { href: "/seller/performance", labelKey: "seller.navPerformance" as const, icon: Award },
  { href: "/seller/payouts", labelKey: "seller.navPayouts" as const, icon: Wallet },
  { href: "/seller/enquiries", labelKey: "seller.navEnquiries" as const, icon: MessageSquare },
  { href: "/seller/shop", labelKey: "seller.navShop" as const, icon: Store },
] as const;

export function isSellerNavActive(href: string, pathname: string): boolean {
  if (href === "/seller") {
    return pathname === "/seller";
  }
  if (href === "/seller/products/new") {
    return pathname === "/seller/products/new";
  }
  if (href === "/seller/products") {
    return (
      pathname === "/seller/products" ||
      (pathname.startsWith("/seller/products/") && pathname !== "/seller/products/new")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SellerNav({
  variant = "pills",
  onNavigate,
}: {
  variant?: "sidebar" | "pills";
  onNavigate?: () => void;
}) {
  const pathname = usePathname() ?? "/seller";
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const effectivePath = optimisticHref ?? pathname;

  if (variant === "sidebar") {
    return (
      <nav aria-label="Seller Studio sections">
        <ul className="space-y-1">
          {SELLER_NAV_ITEMS.map((item) => {
            const isActive = isSellerNavActive(item.href, effectivePath);
            const Icon = item.icon;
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
                    "group flex min-h-11 items-center gap-3 rounded-full px-3.5 text-sm transition-all",
                    isActive
                      ? "bg-[var(--seller-ink)] font-semibold text-white shadow-xs"
                      : "font-medium text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-colors",
                      isActive
                        ? "text-[var(--seller-accent)]"
                        : "text-[var(--seller-muted)] group-hover:text-[var(--seller-ink)]"
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                  {isActive && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-[var(--seller-accent)]"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav aria-label="Seller Studio sections" className="w-full">
      <ul className="no-scrollbar flex flex-nowrap gap-2 overflow-x-auto py-1">
        {SELLER_NAV_ITEMS.map((item) => {
          const isActive = isSellerNavActive(item.href, effectivePath);
          const Icon = item.icon;
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                onClick={() => {
                  setOptimisticHref(item.href);
                  onNavigate?.();
                }}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-xs font-semibold transition-all",
                  isActive
                    ? "border-[var(--seller-ink)] bg-[var(--seller-ink)] text-white"
                    : "border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                )}
              >
                <Icon
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    isActive ? "text-[var(--seller-accent)]" : "text-[var(--seller-muted)]"
                  )}
                  aria-hidden="true"
                />
                <span>{t(item.labelKey)}</span>
                {isActive && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--seller-accent)]"
                    aria-hidden="true"
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
