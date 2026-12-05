"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const sellerLinks = [
  { href: "/seller", labelKey: "seller.navOverview" as const, exact: true },
  { href: "/seller/orders", labelKey: "seller.navOrders" as const, exact: false },
  { href: "/seller/performance", labelKey: "seller.navPerformance" as const, exact: false },
  { href: "/seller/products", labelKey: "seller.navProducts" as const, exact: true },
  { href: "/seller/products/new", labelKey: "seller.navNewProduct" as const, exact: true },
  { href: "/seller/payouts", labelKey: "seller.navPayouts" as const, exact: false },
  { href: "/seller/enquiries", labelKey: "seller.navEnquiries" as const, exact: false },
  { href: "/seller/shop", labelKey: "seller.navShop" as const, exact: false },
];

export function SellerNav() {
  const pathname = usePathname();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const effectivePath = optimisticHref ?? pathname;

  return (
    <nav
      aria-label="Seller Studio sections"
      className="mt-4 border-b border-[var(--sand-dark)] pb-3"
    >
      <ul className="no-scrollbar -mx-4 flex flex-nowrap gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {sellerLinks.map((item) => {
          const isActive = item.exact
            ? effectivePath === item.href
            : effectivePath === item.href || effectivePath.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                onClick={() => setOptimisticHref(item.href)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors",
                  isActive
                    ? "bg-[var(--forest)] text-white"
                    : "bg-[var(--sand)] text-[var(--charcoal)] hover:bg-[var(--sand-dark)]"
                )}
              >
                {t(item.labelKey)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
