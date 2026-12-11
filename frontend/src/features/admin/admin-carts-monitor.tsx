"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  User,
} from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AdminActiveCartDto,
  AdminActiveCartListDto,
  AdminNotificationDto,
  AdminNotificationListDto,
} from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

export function AdminCartsMonitor() {
  const [carts, setCarts] = useState<AdminActiveCartDto[]>([]);
  const [totalCarts, setTotalCarts] = useState(0);
  const [cartEvents, setCartEvents] = useState<AdminNotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const qParam = new URLSearchParams(window.location.search).get("q");
    if (qParam) setSearchQuery(qParam);
  }, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = searchQuery.trim()
        ? `?q=${encodeURIComponent(searchQuery.trim())}&limit=50`
        : "?limit=50";
      const [cartsRes, eventsRes] = await Promise.all([
        apiFetch<AdminActiveCartListDto>(`/api/v1/admin/carts${qs}`),
        apiFetch<AdminNotificationListDto>("/api/v1/admin/notifications?kind=CART_ADDED&limit=40"),
      ]);
      setCarts(cartsRes.items);
      setTotalCarts(cartsRes.total);
      setCartEvents(eventsRes.items);
      setUnreadCount(eventsRes.unreadCount);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load live carts.");
    } finally {
      setLoading(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    void loadData();
    const timer = window.setInterval(() => {
      void loadData();
    }, 5000);

    const onLocalSync = () => {
      void loadData();
    };
    window.addEventListener("enku:admin-notifications-updated", onLocalSync);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel("enku_admin_events");
        channel.onmessage = () => {
          void loadData();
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
  }, [loadData]);

  async function markRead(id: string) {
    try {
      await apiFetch(`/api/v1/admin/notifications/${id}/read`, { method: "POST" });
      setCartEvents((prev) => prev.map((e) => (e.id === id ? { ...e, isRead: true } : e)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      window.dispatchEvent(new Event("enku:admin-notifications-updated"));
    } catch {
      // Ignore transient poll errors
    }
  }

  async function markAllRead() {
    try {
      await apiFetch("/api/v1/admin/notifications/read-all", { method: "POST" });
      setCartEvents((prev) => prev.map((e) => ({ ...e, isRead: true })));
      setUnreadCount(0);
      window.dispatchEvent(new Event("enku:admin-notifications-updated"));
    } catch {
      // Ignore transient error
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.cartsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.cartsSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={unreadCount > 0 ? "warning" : "success"}>{unreadCount} unread alerts</Badge>
          <Badge tone="neutral">{totalCarts} active buyer carts</Badge>
          <Button type="button" size="sm" variant="secondary" onClick={() => void loadData()}>
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {t("common.errorPrefix")} {error}
        </div>
      )}

      {/* Immediate Cart-Add Notification Stream */}
      <section className="enku-admin-window enku-stage enku-admin-stage">
        <div className="enku-admin-window__chrome">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-[var(--forest)]">
              Immediate Cart-Add Notifications
            </h2>
          </div>
          {unreadCount > 0 && (
            <Button type="button" size="sm" variant="secondary" onClick={() => void markAllRead()}>
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("admin.markAllRead")}</span>
            </Button>
          )}
        </div>

        <div className="p-4 sm:p-6">
          {cartEvents.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--sand-dark)] p-8 text-center text-sm text-[var(--muted)]">
              No cart additions recorded yet. New guest or buyer cart additions appear here immediately.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {cartEvents.map((ev) => (
                <li
                  key={ev.id}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs",
                    !ev.isRead
                      ? "border-[var(--gold)] bg-[var(--gold)]/12"
                      : "border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/60"
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShoppingCart className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                      <p className="font-semibold text-[var(--charcoal)]">{ev.title}</p>
                      {!ev.isRead && <Badge tone="warning">New</Badge>}
                    </div>
                    <p className="text-[var(--charcoal)]/85">{ev.message}</p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {formatEatDateTime(new Date(ev.createdAt))} EAT
                    </p>
                  </div>

                  {!ev.isRead && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void markRead(ev.id)}
                    >
                      Mark read
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Active Signed-in Customer Carts */}
      <section className="enku-admin-window enku-stage enku-admin-stage">
        <div className="enku-admin-window__chrome flex-wrap gap-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-[var(--forest)]">
              Active Customer Shopping Carts
            </h2>
          </div>

          <div className="relative min-w-56">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <label htmlFor="admin-cart-search" className="sr-only">
              Search customer carts by name or email
            </label>
            <input
              id="admin-cart-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter buyer name or email..."
              className="h-10 w-full rounded-xl border border-[var(--sand-dark)] bg-white pr-3 pl-9 text-xs text-[var(--charcoal)]"
            />
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {carts.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[var(--sand-dark)] p-8 text-center text-sm text-[var(--muted)]">
              No active signed-in customer carts match your filter.
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {carts.map((cart) => (
                <article
                  key={cart.cartId}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--charcoal)]">
                          <User className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                          <span>{cart.customerName}</span>
                        </p>
                        <p className="truncate text-xs text-[var(--muted)]">{cart.customerEmail}</p>
                      </div>
                      <Badge tone="accent">{cart.totalUnits} items</Badge>
                    </div>

                    <ul className="divide-y divide-[var(--sand-dark)]/60 rounded-xl border border-[var(--sand-dark)]/70 bg-[var(--offwhite)]/50 px-3">
                      {cart.items.map((line) => (
                        <li
                          key={line.productId}
                          className="flex items-center justify-between gap-2 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/products/${line.slug}`}
                              className="truncate font-semibold text-[var(--forest)] hover:underline"
                            >
                              {line.title}
                            </Link>
                            <p className="truncate text-[11px] text-[var(--muted)]">
                              {line.sellerShopName} · {etb(line.unitPriceMinor)} × {line.quantity}
                            </p>
                          </div>
                          <span className="shrink-0 font-bold text-[var(--charcoal)] tabular-nums">
                            {etb(line.lineTotalMinor)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--sand-dark)]/60 pt-2.5 text-xs">
                    <span className="text-[var(--muted)]">
                      Updated {formatEatDateTime(new Date(cart.updatedAt))} EAT
                    </span>
                    <span className="font-bold text-[var(--forest)] tabular-nums">
                      Subtotal: {etb(cart.subtotalMinor)}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
