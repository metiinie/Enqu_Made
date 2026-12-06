"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FileText,
  History,
  LayoutDashboard,
  PackageCheck,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Tags,
  Users,
} from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const adminLinks = [
  { href: "/admin", labelKey: "admin.navOverview" as const, exact: true, icon: LayoutDashboard },
  { href: "/admin/orders", labelKey: "admin.navOrders" as const, exact: false, icon: PackageCheck },
  { href: "/admin/refunds", labelKey: "admin.navRefunds" as const, exact: false, icon: RotateCcw },
  { href: "/admin/reports", labelKey: "admin.navReports" as const, exact: false, icon: BarChart3 },
  { href: "/admin/sellers", labelKey: "admin.navSellers" as const, exact: false, icon: Store },
  { href: "/admin/products", labelKey: "admin.navProducts" as const, exact: false, icon: ShoppingBag },
  { href: "/admin/reviews", labelKey: "admin.navReviews" as const, exact: false, icon: Star },
  { href: "/admin/homepage", labelKey: "admin.navHomepage" as const, exact: false, icon: Sparkles },
  { href: "/admin/content", labelKey: "admin.navContent" as const, exact: false, icon: FileText },
  { href: "/admin/users", labelKey: "admin.navUsers" as const, exact: false, icon: Users },
  { href: "/admin/categories", labelKey: "admin.navCategories" as const, exact: false, icon: Tags },
  { href: "/admin/settings", labelKey: "admin.navSettings" as const, exact: false, icon: SlidersHorizontal },
  { href: "/admin/audit-log", labelKey: "admin.navAuditLog" as const, exact: false, icon: History },
];

export function AdminNav() {
  const pathname = usePathname();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const effectivePath = optimisticHref ?? pathname;

  return (
    <nav aria-label="Admin sections">
      <ul className="no-scrollbar -mx-4 flex flex-nowrap gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {adminLinks.map((item) => {
          const isActive = item.exact
            ? effectivePath === item.href
            : effectivePath === item.href || effectivePath.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                onClick={() => setOptimisticHref(item.href)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors",
                  isActive
                    ? "bg-[var(--forest)] text-white shadow-sm"
                    : "border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
