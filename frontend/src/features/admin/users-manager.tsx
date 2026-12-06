"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminUserItem, AdminUserList, UserRole, UserStatus } from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";

export function UsersManager() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update user status.");
    } finally {
      setPendingUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.usersTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.usersSubtitle")}</p>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-4 sm:grid-cols-3">
        <div>
          <label htmlFor="user-search" className="sr-only">
            {t("admin.usersSearchPlaceholder")}
          </label>
          <input
            id="user-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("admin.usersSearchPlaceholder")}
            className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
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
            className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
          >
            <option value="">{t("admin.filterAllRoles")}</option>
            <option value="CUSTOMER">CUSTOMER</option>
            <option value="SELLER">SELLER</option>
            <option value="ADMIN">ADMIN</option>
          </select>
        </div>

        <div>
          <label htmlFor="user-status-filter" className="sr-only">
            {t("admin.filterAllStatuses")}
          </label>
          <select
            id="user-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as UserStatus | "")}
            className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
          >
            <option value="">{t("admin.filterAllStatuses")}</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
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
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center text-sm text-[var(--muted)]">
          {t("admin.usersEmpty")}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--sand)]/70 text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joined (EAT)</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sand)]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium text-[var(--charcoal)]">
                      {u.name}
                      {u.sellerShopName && (
                        <span className="block text-xs text-[var(--charcoal)]/65">
                          {u.sellerShopName}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[var(--charcoal)]/85">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          u.status === "ACTIVE"
                            ? "rounded-full bg-[var(--green)] px-2.5 py-0.5 text-xs font-semibold text-white"
                            : "rounded-full bg-[var(--danger)] px-2.5 py-0.5 text-xs font-semibold text-white"
                        }
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--charcoal)]/75">
                      {formatEatDate(new Date(u.createdAt))}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.role !== "ADMIN" && (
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {users.map((u) => (
              <div
                key={u.id}
                className="rounded-xl border border-[var(--sand-dark)] bg-white p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[var(--charcoal)]">{u.name}</p>
                    <p className="text-xs text-[var(--charcoal)]/75">{u.email}</p>
                  </div>
                  <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold">
                    {u.role}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-semibold">{u.status}</span>
                  {u.role !== "ADMIN" && (
                    <Button
                      type="button"
                      size="sm"
                      variant={u.status === "ACTIVE" ? "danger" : "secondary"}
                      disabled={pendingUserId === u.id}
                      onClick={() => void toggleStatus(u)}
                    >
                      {u.status === "ACTIVE" ? t("admin.suspendAction") : t("admin.activateAction")}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
