"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  FileText,
  History,
  LayoutDashboard,
  MessageSquare,
  PackageCheck,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Tags,
  Truck,
  Users,
  Wallet,
} from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const ADMIN_NAV_GROUPS = [
  {
    id: "command",
    labelKey: "admin.navGroupCommand" as const,
    items: [
      {
        href: "/admin",
        labelKey: "admin.navOverview" as const,
        exact: true,
        icon: LayoutDashboard,
      },
    ],
  },
  {
    id: "operations",
    labelKey: "admin.navGroupOperations" as const,
    items: [
      { href: "/admin/sellers", labelKey: "admin.navSellers" as const, exact: false, icon: Store },
      {
        href: "/admin/products",
        labelKey: "admin.navProducts" as const,
        exact: false,
        icon: ShoppingBag,
      },
      {
        href: "/admin/orders",
        labelKey: "admin.navOrders" as const,
        exact: false,
        icon: PackageCheck,
      },
      {
        href: "/admin/carts",
        labelKey: "admin.navCarts" as const,
        exact: false,
        icon: ShoppingCart,
      },
      {
        href: "/admin/refunds",
        labelKey: "admin.navRefunds" as const,
        exact: false,
        icon: RotateCcw,
      },
      {
        href: "/admin/enquiries",
        labelKey: "admin.navEnquiries" as const,
        exact: false,
        icon: MessageSquare,
      },
      { href: "/admin/reviews", labelKey: "admin.navReviews" as const, exact: false, icon: Star },
    ],
  },
  {
    id: "finance",
    labelKey: "admin.navGroupFinance" as const,
    items: [
      {
        href: "/admin/payouts",
        labelKey: "admin.navPayouts" as const,
        exact: false,
        icon: Wallet,
      },
      {
        href: "/admin/reports",
        labelKey: "admin.navReports" as const,
        exact: false,
        icon: BarChart3,
      },
      {
        href: "/admin/categories",
        labelKey: "admin.navCategories" as const,
        exact: false,
        icon: Tags,
      },
      { href: "/admin/users", labelKey: "admin.navUsers" as const, exact: false, icon: Users },
    ],
  },
  {
    id: "governance",
    labelKey: "admin.navGroupGovernance" as const,
    items: [
      {
        href: "/admin/homepage",
        labelKey: "admin.navHomepage" as const,
        exact: false,
        icon: Sparkles,
      },
      {
        href: "/admin/content",
        labelKey: "admin.navContent" as const,
        exact: false,
        icon: FileText,
      },
      {
        href: "/admin/delivery-zones",
        labelKey: "admin.navDeliveryZones" as const,
        exact: false,
        icon: Truck,
      },
      {
        href: "/admin/settings",
        labelKey: "admin.navSettings" as const,
        exact: false,
        icon: SlidersHorizontal,
      },
      {
        href: "/admin/audit-log",
        labelKey: "admin.navAuditLog" as const,
        exact: false,
        icon: History,
      },
    ],
  },
] as const;

export function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  useEffect(() => {
    setOptimisticHref(null);
  }, [pathname]);

  const effectivePath = optimisticHref ?? pathname;

  return (
    <nav aria-label="Admin sections" className="space-y-5">
      {ADMIN_NAV_GROUPS.map((group) => (
        <div key={group.id} className="space-y-1.5">
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-white/55">
            {t(group.labelKey)}
          </p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const isActive = item.exact
                ? effectivePath === item.href
                : effectivePath === item.href || effectivePath.startsWith(`${item.href}/`);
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
                      "flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-white/14 font-semibold text-white shadow-xs ring-1 ring-white/15"
                        : "text-white/80 hover:bg-white/8 hover:text-white"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-[var(--gold)]" : "text-white/65"
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                    {isActive && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--gold)]"
                        aria-hidden="true"
                      />
                    )}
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
