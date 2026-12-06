"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { AuditLogItem, AuditLogList } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";

export function AuditLogViewer() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<AuditLogList>("/api/v1/admin/audit-logs?limit=50");
      setItems(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load audit log.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.auditTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.auditSubtitle")}</p>
        </div>
        <Button type="button" variant="secondary" size="sm" onClick={() => void loadLogs()}>
          Refresh
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>
            {t("common.errorPrefix")} {error}
          </span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadLogs()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center text-sm text-[var(--muted)]">
          {t("admin.auditEmpty")}
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((log) => (
            <li
              key={log.id}
              className="rounded-2xl border border-[var(--sand-dark)] bg-white p-4 text-sm shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-[var(--forest)]/10 px-3 py-1 font-mono text-xs font-semibold text-[var(--forest)]">
                  {log.action}
                </span>
                <span className="text-xs text-[var(--muted)] tabular-nums">
                  {formatEatDateTime(new Date(log.createdAt))} EAT
                </span>
              </div>
              <p className="mt-2 text-[var(--charcoal)]">
                <span className="font-semibold">{log.actorEmail}</span> → {log.entityType} (
                <span className="font-mono text-xs">{log.entityId}</span>)
                {log.requestId ? (
                  <span className="ml-2 font-mono text-xs text-[var(--muted)]">
                    req:{log.requestId.slice(0, 8)}
                  </span>
                ) : null}
              </p>
              {(log.details ?? log.metadata) && (
                <pre className="mt-2 overflow-x-auto rounded-md bg-[var(--offwhite)] p-2 text-xs text-[var(--charcoal)]/85">
                  {JSON.stringify(log.details ?? log.metadata)}
                </pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
