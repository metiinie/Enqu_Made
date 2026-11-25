"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, Search, ShoppingBag, User, X } from "lucide-react";

import { t } from "@/lib/i18n";

const primaryLinks = [
  { href: "/shop", labelKey: "nav.shop" as const },
  { href: "/artisans", labelKey: "nav.artisans" as const },
  { href: "/leaderboard", labelKey: "nav.leaderboard" as const },
  { href: "/become-a-seller", labelKey: "nav.becomeSeller" as const },
];

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--sand-dark)] bg-[var(--offwhite)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-md text-[var(--charcoal)] hover:bg-[var(--sand)] md:hidden"
            aria-label={menuOpen ? t("nav.menuClose") : t("nav.menuOpen")}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <Link
            href="/"
            className="flex items-center gap-2 rounded-sm text-lg font-bold tracking-tight text-[var(--charcoal)]"
          >
            <span
              className="inline-block h-3 w-3 rounded-full bg-[var(--clay)]"
              aria-hidden="true"
            />
            <span>{t("brand.name")}</span>
          </Link>
        </div>

        <form
          action="/shop"
          method="get"
          role="search"
          className="hidden max-w-md flex-1 items-center md:flex"
        >
          <label htmlFor="header-search-desktop" className="sr-only">
            {t("search.placeholder")}
          </label>
          <div className="relative flex w-full items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--charcoal)]/60"
              aria-hidden="true"
            />
            <input
              id="header-search-desktop"
              name="q"
              type="search"
              placeholder={t("search.placeholder")}
              className="h-11 w-full rounded-md border border-[var(--charcoal)]/20 bg-white py-2 pr-3 pl-9 text-sm text-[var(--charcoal)] placeholder:text-[var(--charcoal)]/55 focus:border-[var(--clay)]"
            />
          </div>
        </form>

        <nav aria-label="Primary" className="hidden items-center gap-5 lg:flex">
          {primaryLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-[var(--charcoal)] hover:text-[var(--clay)]"
            >
              {t(item.labelKey)}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1">
          <Link
            href="/account"
            className="inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
            aria-label={t("nav.account")}
          >
            <User className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">{t("nav.account")}</span>
          </Link>
          <Link
            href="/cart"
            className="inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
            aria-label={t("nav.cart")}
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">{t("nav.cart")}</span>
          </Link>
        </div>
      </div>

      {/* Mobile-reachable search bar */}
      <div className="border-t border-[var(--sand)] px-4 py-2 md:hidden">
        <form action="/shop" method="get" role="search" className="flex items-center gap-2">
          <label htmlFor="header-search-mobile" className="sr-only">
            {t("search.placeholder")}
          </label>
          <div className="relative flex flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--charcoal)]/60"
              aria-hidden="true"
            />
            <input
              id="header-search-mobile"
              name="q"
              type="search"
              placeholder={t("search.placeholder")}
              className="h-11 w-full rounded-md border border-[var(--charcoal)]/20 bg-white py-2 pr-3 pl-9 text-sm text-[var(--charcoal)] placeholder:text-[var(--charcoal)]/55"
            />
          </div>
        </form>
      </div>

      {/* Accessible mobile menu */}
      {menuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="border-t border-[var(--sand-dark)] bg-[var(--offwhite)] px-4 py-3 md:hidden"
        >
          <ul className="flex flex-col gap-1">
            {primaryLinks.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-11 items-center rounded-md px-3 text-base font-medium text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  {t(item.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
