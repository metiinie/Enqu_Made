"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Menu, PackageCheck, RotateCcw, ShieldCheck, Store, X } from "lucide-react";

import { ADMIN_NAV_GROUPS, AdminNav } from "@/features/admin/admin-nav";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface AdminShellProps {
  user: {
    name: string;
    email: string;
    role: string;
  };
  children: React.ReactNode;
}

function getSectionLabel(pathname: string): string {
  for (const group of ADMIN_NAV_GROUPS) {
    for (const item of group.items) {
      const matched = item.exact
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (matched) {
        return t(item.labelKey);
      }
    }
  }
  return t("admin.shellTitle");
}

const ADMIN_MOBILE_TABS = [
  { href: "/admin", labelKey: "admin.navOverview" as const, icon: LayoutDashboard, exact: true },
  { href: "/admin/sellers", labelKey: "admin.navSellers" as const, icon: Store, exact: false },
  { href: "/admin/orders", labelKey: "admin.navOrders" as const, icon: PackageCheck, exact: false },
  { href: "/admin/refunds", labelKey: "admin.navRefunds" as const, icon: RotateCcw, exact: false },
] as const;

function AdminSidebarBrand() {
  return (
    <Link href="/admin" className="flex items-center gap-3 rounded-lg focus-visible:outline-white">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/12 text-[var(--gold)] ring-1 ring-white/15">
        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate font-display text-base font-semibold tracking-tight text-white">
          {t("brand.name")}
        </p>
        <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-white/65">
          {t("admin.shellTitle")}
        </p>
      </div>
    </Link>
  );
}

export function AdminShell({ user, children }: AdminShellProps) {
  const pathname = usePathname() ?? "/admin";
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  const currentSection = getSectionLabel(pathname);

  return (
    <div className="min-h-screen bg-[var(--offwhite)] lg:grid lg:grid-cols-[268px_minmax(0,1fr)]">
      {/* Desktop Persistent Management Sidebar */}
      <aside
        aria-label="Admin workspace sidebar"
        className="hidden border-r border-[var(--sand-dark)] bg-[var(--forest-deep)] text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col"
      >
        <div className="tibeb-rule h-1 w-full shrink-0" aria-hidden="true" />
        <div className="border-b border-white/10 px-5 py-4">
          <AdminSidebarBrand />
        </div>

        <div className="no-scrollbar flex-1 overflow-y-auto px-3 py-5">
          <AdminNav />
        </div>

        <div className="border-t border-white/10 bg-black/15 px-4 py-3.5 text-xs">
          <p className="font-semibold text-white">{user.name}</p>
          <p className="truncate text-white/65">{user.email}</p>
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--gold)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--gold)]" aria-hidden="true" />
            {t("admin.roleEatMeta", { role: user.role })}
          </p>
        </div>
      </aside>

      {/* Mobile / Tablet Drawer Navigation */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Admin navigation">
          <div
            className="fixed inset-0 bg-[var(--charcoal)]/55 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-[var(--forest-deep)] text-white shadow-xl">
            <div className="tibeb-rule h-1 w-full shrink-0" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
              <AdminSidebarBrand />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t("admin.closeNavAria")}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-white/85 hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="no-scrollbar flex-1 overflow-y-auto px-3 py-4">
              <AdminNav onNavigate={() => setDrawerOpen(false)} />
            </div>

            <div className="border-t border-white/10 bg-black/15 px-4 py-3.5 text-xs">
              <p className="font-semibold text-white">{user.name}</p>
              <p className="truncate text-white/65">{user.email}</p>
            </div>
          </aside>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-[var(--sand-dark)] bg-white/95 backdrop-blur-md">
          <div className="tibeb-rule h-0.5 w-full lg:hidden" aria-hidden="true" />
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label={t("admin.openNavAria")}
                aria-expanded={drawerOpen}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] text-[var(--forest)] hover:bg-[var(--sand)] lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-[var(--forest)]/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--forest)]">
                    {t("admin.shellTitle")}
                  </span>
                  <span className="hidden text-xs text-[var(--muted)] sm:inline">
                    {currentSection}
                  </span>
                  <span className="hidden text-xs text-[var(--muted)] md:inline">
                    · Africa/Addis_Ababa
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs font-medium text-[var(--muted)] sm:hidden">
                  {currentSection}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-[var(--charcoal)]">{user.name}</p>
                <p className="text-[11px] text-[var(--muted)]">{user.email}</p>
              </div>
              <SignOutButton />
            </div>
          </div>
        </header>

        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-24 lg:px-8 lg:pb-8">
          {children}
        </div>

        {/* Focused 5-Tab Mobile / Tablet Admin Bar */}
        <nav
          aria-label="Admin mobile bar"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--sand-dark)] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
          <ul className="grid h-16 grid-cols-5">
            {ADMIN_MOBILE_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.exact
                ? pathname === tab.href
                : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
              return (
                <li key={tab.href} className="min-w-0">
                  <Link
                    href={tab.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "relative flex h-full min-h-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition-colors",
                      isActive
                        ? "text-[var(--forest)]"
                        : "text-[var(--muted)] hover:text-[var(--charcoal)]"
                    )}
                  >
                    {isActive && (
                      <span
                        className="absolute top-0 h-0.5 w-8 rounded-full bg-[var(--forest)]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={cn("h-5 w-5", isActive && "stroke-[2.3]")}
                      aria-hidden="true"
                    />
                    <span className="max-w-full truncate">{t(tab.labelKey)}</span>
                  </Link>
                </li>
              );
            })}

            <li className="min-w-0">
              <button
                type="button"
                aria-expanded={drawerOpen}
                aria-label={t("admin.openMoreAria")}
                onClick={() => setDrawerOpen((prev) => !prev)}
                className={cn(
                  "relative flex h-full min-h-11 w-full flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition-colors",
                  drawerOpen
                    ? "text-[var(--forest)]"
                    : "text-[var(--muted)] hover:text-[var(--charcoal)]"
                )}
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
                <span className="max-w-full truncate">{t("admin.moreTab")}</span>
              </button>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  );
}
