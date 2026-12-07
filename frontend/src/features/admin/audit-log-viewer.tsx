"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Code2, History, RefreshCw, Search, ShieldCheck } from "lucide-react";

import { Badge, Count } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { AuditLogItem, AuditLogList } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type AuditDomain = "ALL" | "FINANCE" | "TRUST" | "CATALOGUE" | "GOVERNANCE";

function classifyAuditDomain(action: string): Exclude<AuditDomain, "ALL"> {
  const upper = action.toUpperCase();
  if (upper.includes("PAYOUT") || upper.includes("REFUND") || upper.includes("ORDER")) {
    return "FINANCE";
  }
  if (upper.includes("SELLER") || upper.includes("USER") || upper.includes("REVIEW")) {
    return "TRUST";
  }
  if (upper.includes("PRODUCT") || upper.includes("CATEGORY") || upper.includes("HOMEPAGE")) {
    return "CATALOGUE";
  }
  return "GOVERNANCE";
}

function domainBadgeTone(domain: Exclude<AuditDomain, "ALL">): "accent" | "warning" | "success" | "neutral" {
  switch (domain) {
    case "FINANCE":
      return "warning";
    case "TRUST":
      return "success";
    case "CATALOGUE":
      return "neutral";
    case "GOVERNANCE":
      return "accent";
  }
}

export function AuditLogViewer() {
  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState<AuditDomain>("ALL");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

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

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((log) => {
      if (domainFilter !== "ALL" && classifyAuditDomain(log.action) !== domainFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${log.action} ${log.actorEmail} ${log.actorName} ${log.entityType} ${log.entityId} ${log.requestId ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, domainFilter, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.auditTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.auditSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">
            <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
            Immutable Trail
          </Badge>
          <Badge tone="neutral">
            <Count value={filteredItems.length} duration={250} /> events
          </Badge>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadLogs()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="enku-admin-window enku-stage enku-admin-stage">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sand-dark)] bg-[var(--offwhite)]/65 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Audit domain filter">
            {(
              [
                { id: "ALL", label: "All Events" },
                { id: "GOVERNANCE", label: "Settings & Policy" },
                { id: "TRUST", label: "Sellers, Users & Reviews" },
                { id: "FINANCE", label: "Orders, Refunds & Payouts" },
                { id: "CATALOGUE", label: "Catalogue & Homepage" },
              ] as const
            ).map((tab) => {
              const active = domainFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDomainFilter(tab.id)}
                  className={cn(
                    "min-h-9 rounded-full px-3.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-[var(--forest)] text-white shadow-xs"
                      : "bg-white text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)] hover:bg-[var(--sand)]"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <span className="text-xs font-medium text-[var(--muted)]">Timestamps in EAT</span>
        </div>

        <div className="p-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <label htmlFor="audit-search" className="sr-only">
              Search audit events
            </label>
            <input
              id="audit-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by action, admin email, entity ID, or request ID..."
              className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white pr-3.5 pl-10 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            />
          </div>
        </div>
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
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-20 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center text-sm text-[var(--muted)]">
          <History className="mx-auto mb-2 h-6 w-6 text-[var(--muted)]" aria-hidden="true" />
          {items.length === 0 ? t("admin.auditEmpty") : "No audit events match your filter."}
        </div>
      ) : (
        /* Chronological Compliance Timeline */
        <ol className="relative ml-3 space-y-4 border-l-2 border-[var(--sand-dark)] pl-6">
          {filteredItems.map((log) => {
            const domain = classifyAuditDomain(log.action);
            const payload = log.details ?? log.metadata;
            const payloadEntries = payload ? Object.entries(payload) : [];
            const showRaw = Boolean(expandedIds[log.id]);

            return (
              <li key={log.id} className="relative">
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-5 -left-[31px] h-3.5 w-3.5 rounded-full border-2 border-white shadow-2xs",
                    domain === "FINANCE"
                      ? "bg-[var(--gold)]"
                      : domain === "TRUST"
                        ? "bg-[var(--green)]"
                        : domain === "GOVERNANCE"
                          ? "bg-[var(--forest)]"
                          : "bg-[var(--clay)]"
                  )}
                />

                <article className="rounded-2xl border border-[var(--sand-dark)] bg-white p-4 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={domainBadgeTone(domain)}>{domain}</Badge>
                      <span className="rounded-lg bg-[var(--offwhite)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--forest)] ring-1 ring-[var(--sand-dark)]/70">
                        {log.action}
                      </span>
                    </div>
                    <span className="text-xs font-medium text-[var(--muted)] tabular-nums">
                      {formatEatDateTime(new Date(log.createdAt))} EAT
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--charcoal)]">
                    <p>
                      <span className="font-semibold">{log.actorName || log.actorEmail}</span>{" "}
                      <span className="text-[var(--muted)]">({log.actorEmail})</span>{" "}
                      <span className="text-[var(--muted)]">acted on</span>{" "}
                      <span className="font-semibold">{log.entityType}</span>{" "}
                      <span className="rounded bg-[var(--sand)]/60 px-1.5 py-0.5 font-mono text-[11px]">
                        {log.entityId}
                      </span>
                    </p>

                    {log.requestId && (
                      <span className="font-mono text-[11px] text-[var(--muted)]">
                        req:{log.requestId.slice(0, 8)}
                      </span>
                    )}
                  </div>

                  {payload && payloadEntries.length > 0 && (
                    <div className="space-y-2 border-t border-[var(--sand-dark)]/50 pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {payloadEntries.slice(0, 4).map(([key, val]) => (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1 rounded-md bg-[var(--offwhite)] px-2 py-0.5 text-[11px] text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)]/60"
                            >
                              <span className="font-semibold text-[var(--muted)]">{key}:</span>
                              <span className="max-w-[180px] truncate font-mono">
                                {typeof val === "object" && val !== null
                                  ? JSON.stringify(val)
                                  : String(val)}
                              </span>
                            </span>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedIds((prev) => ({ ...prev, [log.id]: !prev[log.id] }))
                          }
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-[var(--forest)] hover:bg-[var(--sand)]/50"
                        >
                          <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {showRaw ? "Hide JSON" : "Raw payload"}
                        </button>
                      </div>

                      {showRaw && (
                        <pre className="overflow-x-auto rounded-xl bg-[var(--offwhite)] p-3 text-xs text-[var(--charcoal)]/85">
                          {JSON.stringify(payload, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
