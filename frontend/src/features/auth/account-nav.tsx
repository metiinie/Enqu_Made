"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, MapPin, Package, Sparkles, User } from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ACCOUNT_TABS = [
  { href: "/account", labelKey: "nav.account" as const, icon: User, exact: true },
  { href: "/account/orders", labelKey: "orders.title" as const, icon: Package, exact: false },
  { href: "/account/addresses", labelKey: "addresses.title" as const, icon: MapPin, exact: false },
  { href: "/account/wishlist", labelKey: "wishlist.title" as const, icon: Heart, exact: false },
] as const;

export function AccountNav({ isSeller }: { isSeller: boolean }) {
  const pathname = usePathname() ?? "/account";

  return (
    <div className="border-b border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/90">
      <nav
        aria-label="Customer account sections"
        className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5"
      >
        <ul className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center gap-2 overflow-x-auto py-0.5">
          {ACCOUNT_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.exact
              ? pathname === tab.href
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <li key={tab.href} className="shrink-0">
                <Link
                  href={tab.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors",
                    isActive
                      ? "border-[var(--forest)] bg-[var(--forest)] text-white"
                      : "border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t(tab.labelKey)}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        {isSeller && (
          <Link
            href="/seller"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--sand)] px-3.5 text-xs font-semibold text-[var(--clay-strong)] transition-colors hover:bg-[var(--sand-dark)]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t("nav.sellerDashboard")}</span>
          </Link>
        )}
      </nav>
    </div>
  );
}
