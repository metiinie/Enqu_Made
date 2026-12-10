"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Award, LayoutGrid, ShoppingBag, Store, User } from "lucide-react";

import { useCartSnapshot } from "@/features/cart/use-cart-snapshot";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function MobileBottomNav() {
  const pathname = usePathname();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const { ready, isAuthenticated, totalUnits } = useCartSnapshot();

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  // Hide on admin/seller workspaces and pages that already own a dedicated sticky mobile bottom action bar
  if (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/seller" ||
    pathname.startsWith("/seller/") ||
    pathname.startsWith("/products/") ||
    pathname.startsWith("/checkout")
  ) {
    return null;
  }

  const profileHref = !ready || isAuthenticated ? "/account" : "/login";

  const profileLabel = !ready || isAuthenticated ? t("nav.account") : t("nav.signIn");

  const items = [
    { href: "/shop", label: t("nav.shop"), icon: LayoutGrid, exact: false },
    { href: "/artisans", label: t("nav.artisans"), icon: Store, exact: false },
    { href: "/leaderboard", label: t("nav.leaderboardShort"), icon: Award, exact: false },
    { href: "/cart", label: t("nav.cart"), icon: ShoppingBag, exact: false, badge: totalUnits },
    { href: profileHref, label: profileLabel, icon: User, exact: false },
  ];

  return (
    <nav
      aria-label={t("nav.mobileAppBarAria")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="grid h-16 grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          const activePath = pendingHref ?? pathname;
          const isActive = item.exact
            ? activePath === item.href
            : activePath === item.href || activePath.startsWith(`${item.href}/`);

          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                onClick={() => setPendingHref(item.href)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex h-full min-h-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition-colors",
                  isActive
                    ? "text-[var(--clay-strong)]"
                    : "text-[var(--muted)] hover:text-[var(--charcoal)]"
                )}
              >
                {isActive && (
                  <span
                    className="absolute top-0 h-0.5 w-8 rounded-full bg-[var(--clay-strong)]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative inline-flex items-center justify-center">
                  <Icon
                    className={cn("h-5 w-5", isActive && "stroke-[2.3]")}
                    aria-hidden="true"
                  />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      aria-live="polite"
                      className="absolute -top-1.5 -right-2.5 inline-flex min-w-4 items-center justify-center rounded-full bg-[var(--clay)] px-1 text-[10px] font-bold leading-4 text-white tabular-nums"
                    >
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
