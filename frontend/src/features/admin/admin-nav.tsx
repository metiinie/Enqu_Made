"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const adminLinks = [
  { href: "/admin", labelKey: "admin.navOverview" as const, exact: true },
  { href: "/admin/orders", labelKey: "admin.navOrders" as const, exact: false },
  { href: "/admin/refunds", labelKey: "admin.navRefunds" as const, exact: false },
  { href: "/admin/reports", labelKey: "admin.navReports" as const, exact: false },
  { href: "/admin/sellers", labelKey: "admin.navSellers" as const, exact: false },
  { href: "/admin/products", labelKey: "admin.navProducts" as const, exact: false },
  { href: "/admin/reviews", labelKey: "admin.navReviews" as const, exact: false },
  { href: "/admin/homepage", labelKey: "admin.navHomepage" as const, exact: false },
  { href: "/admin/content", labelKey: "admin.navContent" as const, exact: false },
  { href: "/admin/users", labelKey: "admin.navUsers" as const, exact: false },
  { href: "/admin/categories", labelKey: "admin.navCategories" as const, exact: false },
  { href: "/admin/settings", labelKey: "admin.navSettings" as const, exact: false },
  { href: "/admin/audit-log", labelKey: "admin.navAuditLog" as const, exact: false },
];

export function AdminNav() {
  const pathname = usePathname();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const effectivePath = optimisticHref ?? pathname;

  return (
    <nav aria-label="Admin sections" className="mt-4 border-b border-[var(--sand-dark)] pb-3">
      <ul className="no-scrollbar -mx-4 flex flex-nowrap gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {adminLinks.map((item) => {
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
