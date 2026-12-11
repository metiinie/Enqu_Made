"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Lock, Mail, Phone, Search, ShieldCheck, Store, UserCheck, Users } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminUserItem, AdminUserList, UserRole, UserStatus } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function roleBadgeTone(role: UserRole): "accent" | "warning" | "neutral" {
  switch (role) {
    case "ADMIN":
      return "accent";
    case "SELLER":
      return "warning";
    case "CUSTOMER":
      return "neutral";
  }
}

function avatarToneClass(role: UserRole): string {
  switch (role) {
    case "ADMIN":
      return "bg-[var(--forest-deep)] text-white";
    case "SELLER":
      return "bg-[var(--clay)] text-white";
    case "CUSTOMER":
      return "bg-[var(--sand)] text-[var(--forest)]";
  }
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return "?";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  const last = parts[parts.length - 1] ?? "";
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function UsersManager() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [statusFilter, setStatusFilter] = useState<UserStatus | "">("");
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (roleFilter) params.set("role", roleFilter);
      if (statusFilter) params.set("status", statusFilter);
      const suffix = params.toString() ? `?${params.toString()}` : "";
      const data = await apiFetch<AdminUserList>(`/api/v1/admin/users${suffix}`);
      setUsers(data.items);
      setTotalCount(data.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [query, roleFilter, statusFilter]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function toggleStatus(user: AdminUserItem) {
    const nextStatus: UserStatus = user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setPendingUserId(user.id);
    setError(null);
    try {
      const updated = await apiFetch<AdminUserItem>(`/api/v1/admin/users/${user.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      showActionToast({
        dedupeKey: `admin-user-${user.id}`,
        title: nextStatus === "ACTIVE" ? "Account reactivated!" : "Account suspended",
        message: `${user.name} (${user.email}) is now ${nextStatus.toLowerCase()}.`,
        tone: nextStatus === "ACTIVE" ? "success" : "warning",
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update user status.");
    } finally {
      setPendingUserId(null);
    }
  }

  const directoryStats = useMemo(() => {
    let sellers = 0;
    let active = 0;
    let suspended = 0;
    for (const u of users) {
      if (u.role === "SELLER") sellers += 1;
      if (u.status === "ACTIVE") active += 1;
      else suspended += 1;
    }
    return { sellers, active, suspended };
  }, [users]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.usersTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.usersSubtitle")}</p>
        </div>

        {/* Directory Telemetry Strip */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">
            <Users className="mr-1 h-3 w-3" aria-hidden="true" />
            {totalCount} matching
          </Badge>
          <Badge tone="success">
            <UserCheck className="mr-1 h-3 w-3" aria-hidden="true" />
            {directoryStats.active} active
          </Badge>
          {directoryStats.suspended > 0 && (
            <Badge tone="danger">{directoryStats.suspended} suspended</Badge>
          )}
        </div>
      </div>

      {/* Role Pill Bar + Search & Status Filter */}
      <div className="enku-admin-window enku-stage enku-admin-stage">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sand-dark)] bg-[var(--offwhite)]/65 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by role">
            {(
              [
                { value: "", label: t("admin.filterAllRoles") },
                { value: "CUSTOMER", label: "Customers" },
                { value: "SELLER", label: "Artisan Sellers" },
                { value: "ADMIN", label: "Admins" },
              ] as const
            ).map((opt) => {
              const active = roleFilter === opt.value;
              return (
                <button
                  key={opt.value || "ALL"}
                  type="button"
                  onClick={() => setRoleFilter(opt.value)}
                  className={cn(
                    "min-h-9 rounded-full px-3.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-[var(--forest)] text-white shadow-xs"
                      : "bg-white text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)] hover:bg-[var(--sand)]"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="user-status-filter" className="sr-only">
              {t("admin.filterAllStatuses")}
            </label>
            <select
              id="user-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as UserStatus | "")}
              className="h-10 rounded-xl border border-[var(--sand-dark)] bg-white px-3 text-xs font-semibold text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
            >
              <option value="">{t("admin.filterAllStatuses")}</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <label htmlFor="user-search" className="sr-only">
              {t("admin.usersSearchPlaceholder")}
            </label>
            <input
              id="user-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("admin.usersSearchPlaceholder")}
              className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white pr-3.5 pl-10 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
            />
          </div>

          <div>
            <label htmlFor="user-role-filter" className="sr-only">
              {t("admin.filterAllRoles")}
            </label>
            <select
              id="user-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as UserRole | "")}
              className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
            >
              <option value="">{t("admin.filterAllRoles")}</option>
              <option value="CUSTOMER">CUSTOMER</option>
              <option value="SELLER">SELLER</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>
            {t("common.errorPrefix")} {error}
          </span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadUsers()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center text-sm text-[var(--muted)]">
          {t("admin.usersEmpty")}
        </div>
      ) : (
        /* Role-Segregated Identity Cards Grid */
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {users.map((u) => (
            <article
              key={u.id}
              className={cn(
                "flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs transition-colors",
                u.status === "SUSPENDED"
                  ? "border-[var(--danger)]/40 bg-[var(--danger)]/5"
                  : "border-[var(--sand-dark)] hover:border-[var(--forest)]/35"
              )}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-display text-sm font-bold",
                        avatarToneClass(u.role)
                      )}
                      aria-hidden="true"
                    >
                      {initialsOf(u.name)}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold text-[var(--charcoal)]">{u.name}</h2>
                      <p className="truncate text-xs text-[var(--muted)]">
                        Joined {formatEatDate(new Date(u.createdAt))}
                      </p>
                    </div>
                  </div>
                  <Badge tone={roleBadgeTone(u.role)}>{u.role}</Badge>
                </div>

                <div className="space-y-1.5 rounded-xl border border-[var(--sand-dark)]/60 bg-[var(--offwhite)]/65 p-3 text-xs text-[var(--charcoal)]">
                  <p className="flex items-center gap-2 truncate">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                    <span className="truncate">{u.email}</span>
                  </p>
                  {u.phone && (
                    <p className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                      <span className="tabular-nums">{u.phone}</span>
                    </p>
                  )}
                  {u.sellerShopName && (
                    <p className="flex items-center gap-2 truncate font-medium text-[var(--forest)]">
                      <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{u.sellerShopName}</span>
                      {u.sellerStatus && (
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)]">
                          {u.sellerStatus}
                        </span>
                      )}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[var(--muted)]">
                    <Link
                      href={`/admin/orders?q=${encodeURIComponent(u.email)}`}
                      className="font-semibold text-[var(--forest)] hover:underline"
                    >
                      Orders: {u.ordersCount ?? 0}
                    </Link>
                    <span>·</span>
                    <Link
                      href={`/admin/carts?q=${encodeURIComponent(u.email)}`}
                      className="font-semibold text-[var(--forest)] hover:underline"
                    >
                      Cart items: {u.activeCartItemsCount ?? 0}
                    </Link>
                    <span>·</span>
                    <span>Wishlist: {u.wishlistCount ?? 0}</span>
                    {u.sellerShopName && (
                      <>
                        <span>·</span>
                        <Link
                          href={`/admin/sellers?q=${encodeURIComponent(u.email)}`}
                          className="font-semibold text-[var(--forest)] hover:underline"
                        >
                          Seller studio
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--sand-dark)]/60 pt-3">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide",
                    u.status === "ACTIVE"
                      ? "bg-[var(--green)]/15 text-[var(--green-strong)]"
                      : "bg-[var(--danger)]/15 text-[var(--danger)]"
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      u.status === "ACTIVE" ? "bg-[var(--green-strong)]" : "bg-[var(--danger)]"
                    )}
                    aria-hidden="true"
                  />
                  {u.status}
                </span>

                {u.role === "ADMIN" ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted)]">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                    Protected Admin
                  </span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant={u.status === "ACTIVE" ? "danger" : "secondary"}
                    disabled={pendingUserId === u.id}
                    onClick={() => void toggleStatus(u)}
                  >
                    {u.status === "ACTIVE"
                      ? t("admin.suspendAction")
                      : t("admin.activateAction")}
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
