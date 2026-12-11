"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CheckCheck,
  LayoutDashboard,
  Menu,
  PackageCheck,
  RotateCcw,
  ShoppingCart,
  Store,
  X,
} from "lucide-react";

import { EnquLogo } from "@/components/brand/enqu-logo";
import { ADMIN_NAV_GROUPS, AdminNav } from "@/features/admin/admin-nav";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { apiFetch } from "@/lib/api";
import type { AdminNotificationDto, AdminNotificationListDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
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
      <EnquLogo size={40} className="h-10 w-10 ring-white/20" />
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
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<AdminNotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveToast, setLiveToast] = useState<AdminNotificationDto | null>(null);
  const latestSeenIdRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<AdminNotificationListDto>("/api/v1/admin/notifications?limit=25");
      setNotifications(res.items);
      setUnreadCount(res.unreadCount);

      const topUnread = res.items.find((item) => !item.isRead) ?? null;
      if (!hydratedRef.current) {
        hydratedRef.current = true;
        latestSeenIdRef.current = res.items[0]?.id ?? null;
      } else if (topUnread && topUnread.id !== latestSeenIdRef.current) {
        latestSeenIdRef.current = topUnread.id;
        setLiveToast(topUnread);
      } else if (res.items[0]) {
        latestSeenIdRef.current = res.items[0].id;
      }
    } catch {
      // Keep existing notification state on background poll failure
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 4000);

    const onLocalSync = () => {
      void loadNotifications();
    };
    window.addEventListener("enku:admin-notifications-updated", onLocalSync);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel("enku_admin_events");
        channel.onmessage = () => {
          void loadNotifications();
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("enku:admin-notifications-updated", onLocalSync);
      channel?.close();
    };
  }, [loadNotifications]);

  async function markNotificationRead(id: string) {
    try {
      const updated = await apiFetch<AdminNotificationDto>(
        `/api/v1/admin/notifications/${id}/read`,
        { method: "POST" }
      );
      setNotifications((prev) => prev.map((n) => (n.id === id ? updated : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      if (liveToast?.id === id) {
        setLiveToast(null);
      }
      window.dispatchEvent(new Event("enku:admin-notifications-updated"));
    } catch {
      // Ignore transient error
    }
  }

  async function markAllRead() {
    try {
      await apiFetch("/api/v1/admin/notifications/read-all", { method: "POST" });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      setLiveToast(null);
      window.dispatchEvent(new Event("enku:admin-notifications-updated"));
    } catch {
      // Ignore transient error
    }
  }

  useEffect(() => {
    setDrawerOpen(false);
    setNotifOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen && !notifOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, notifOpen]);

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
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation"
        >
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

            <div className="relative flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                aria-label={`${t("admin.notificationsTitle")} (${unreadCount} unread)`}
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] text-[var(--forest)] hover:bg-[var(--sand)]"
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--gold)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--charcoal)] tabular-nums ring-2 ring-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label={t("admin.notificationsTitle")}
                  className="absolute top-13 right-0 z-50 w-88 max-w-[92vw] overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-xl"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--sand-dark)] bg-[var(--offwhite)] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Bell className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                      <span className="text-sm font-semibold text-[var(--forest)]">
                        {t("admin.notificationsTitle")}
                      </span>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--forest)] hover:bg-[var(--sand)]"
                      >
                        <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t("admin.markAllRead")}</span>
                      </button>
                    )}
                  </div>

                  <div className="max-h-96 divide-y divide-[var(--sand-dark)]/70 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-[var(--muted)]">
                        {t("admin.notificationsEmpty")}
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            "flex flex-col gap-1.5 px-4 py-3 text-xs transition-colors",
                            !n.isRead ? "bg-[var(--gold)]/10" : "bg-white"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[var(--charcoal)]">{n.title}</p>
                            {!n.isRead && (
                              <span
                                className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--forest)]"
                                aria-label="Unread"
                              />
                            )}
                          </div>
                          <p className="text-[var(--muted)] leading-relaxed">{n.message}</p>
                          <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                            <span className="text-[var(--muted)]">
                              {formatEatDateTime(new Date(n.createdAt))}
                            </span>
                            <div className="flex items-center gap-2">
                              {n.href && (
                                <Link
                                  href={n.href}
                                  onClick={() => {
                                    if (!n.isRead) void markNotificationRead(n.id);
                                    setNotifOpen(false);
                                  }}
                                  className="font-semibold text-[var(--forest)] hover:underline"
                                >
                                  Open
                                </Link>
                              )}
                              {!n.isRead && (
                                <button
                                  type="button"
                                  onClick={() => void markNotificationRead(n.id)}
                                  className="font-semibold text-[var(--charcoal)] hover:underline"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="border-t border-[var(--sand-dark)] bg-[var(--offwhite)] px-4 py-2.5 text-center">
                    <Link
                      href="/admin/carts"
                      onClick={() => setNotifOpen(false)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--forest)] hover:underline"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open Live Carts & Alerts</span>
                    </Link>
                  </div>
                </div>
              )}

              <div className="hidden text-right sm:block">
                <p className="text-xs font-semibold text-[var(--charcoal)]">{user.name}</p>
                <p className="text-[11px] text-[var(--muted)]">{user.email}</p>
              </div>
              <SignOutButton />
            </div>
          </div>
        </header>

        {liveToast && (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-[var(--gold)] bg-[var(--gold)]/20 px-4 py-2.5 text-xs text-[var(--charcoal)] sm:px-6 lg:px-8"
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <ShoppingCart className="h-4 w-4 shrink-0 text-[var(--forest)]" aria-hidden="true" />
                <p className="truncate font-semibold">{liveToast.title}</p>
                <span className="hidden truncate text-[var(--charcoal)]/80 md:inline">
                  — {liveToast.message}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {liveToast.href && (
                  <Link
                    href={liveToast.href}
                    onClick={() => void markNotificationRead(liveToast.id)}
                    className="rounded-lg bg-[var(--forest)] px-2.5 py-1 font-semibold text-white hover:bg-[var(--forest-deep)]"
                  >
                    Inspect
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => void markNotificationRead(liveToast.id)}
                  className="rounded-lg border border-[var(--sand-dark)] bg-white px-2.5 py-1 font-semibold text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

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
