"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Mail,
  MessageSquare,
  Package,
  RefreshCw,
  Search,
  Store,
} from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { AdminEnquiryDto, AdminEnquiryListDto, EnquiryStatus } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ENQUIRY_TABS: Array<{ value: "" | EnquiryStatus; label: string }> = [
  { value: "", label: "All enquiries" },
  { value: "OPEN", label: "Open" },
  { value: "ANSWERED", label: "Answered" },
  { value: "CLOSED", label: "Closed" },
];

function enquiryStatusStyles(status: EnquiryStatus): {
  pill: string;
  dot: string;
  label: string;
} {
  switch (status) {
    case "ANSWERED":
      return {
        pill: "border-[var(--green)]/25 bg-[var(--green)]/12 text-[var(--green-strong)]",
        dot: "bg-[var(--green-strong)]",
        label: "Answered",
      };
    case "OPEN":
      return {
        pill: "border-[var(--gold)]/45 bg-[var(--gold)]/18 text-[var(--charcoal)]",
        dot: "bg-[var(--gold)]",
        label: "Open",
      };
    case "CLOSED":
    default:
      return {
        pill: "border-[var(--sand-dark)] bg-[var(--sand)] text-[var(--muted)]",
        dot: "bg-[var(--muted)]",
        label: "Closed",
      };
  }
}

export function AdminEnquiriesManager() {
  const [items, setItems] = useState<AdminEnquiryDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<"" | EnquiryStatus>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadEnquiries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (statusFilter) params.set("status", statusFilter);
      const res = await apiFetch<AdminEnquiryListDto>(
        `/api/v1/admin/enquiries?${params.toString()}`
      );
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load enquiries.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadEnquiries();
  }, [loadEnquiries]);

  async function updateEnquiry(
    enquiry: AdminEnquiryDto,
    payload: { status?: EnquiryStatus; reply?: string }
  ) {
    setBusyId(enquiry.id);
    setError(null);
    try {
      const updated = await apiFetch<AdminEnquiryDto>(`/api/v1/admin/enquiries/${enquiry.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      if (payload.reply) {
        setReplyDrafts((prev) => ({ ...prev, [enquiry.id]: "" }));
      }
      showActionToast({
        dedupeKey: `admin-enq-${enquiry.id}`,
        title: payload.reply ? "Reply sent to customer" : `Enquiry marked ${updated.status.toLowerCase()}`,
        message: `${enquiry.sellerShopName} · ${enquiry.name}`,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update enquiry.");
    } finally {
      setBusyId(null);
    }
  }

  const stats = useMemo(() => {
    let openCount = 0;
    let answeredCount = 0;
    let closedCount = 0;
    for (const item of items) {
      if (item.status === "OPEN") openCount += 1;
      else if (item.status === "ANSWERED") answeredCount += 1;
      else closedCount += 1;
    }
    return { openCount, answeredCount, closedCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((enq) =>
      `${enq.name} ${enq.email} ${enq.sellerShopName} ${enq.productTitle ?? ""} ${enq.message} ${enq.reply ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [items, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.enquiriesTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.enquiriesSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">
            <MessageSquare className="mr-1 h-3 w-3" aria-hidden="true" />
            {total} total
          </Badge>
          {stats.openCount > 0 && <Badge tone="warning">{stats.openCount} open</Badge>}
          <Badge tone="success">{stats.answeredCount} answered</Badge>
        </div>
      </div>

      <section className="enku-admin-window enku-stage enku-admin-stage">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sand-dark)] bg-[var(--offwhite)]/65 px-4 py-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter enquiries by status"
          >
            {ENQUIRY_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value || "ALL"}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(tab.value)}
                  className={cn(
                    "inline-flex min-h-9 items-center rounded-full px-3.5 text-xs font-semibold transition-colors",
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

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2 sm:max-w-sm">
            <div className="relative min-w-44 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search customer enquiries"
                placeholder="Search buyer, studio, product..."
                className="h-10 w-full rounded-full border border-[var(--sand-dark)] bg-white pr-3 pl-8 text-xs text-[var(--charcoal)] placeholder:text-[var(--muted)]"
              />
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadEnquiries()}
              disabled={loading}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {error && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
            >
              <span>{error}</span>
              <Button type="button" variant="secondary" size="sm" onClick={() => void loadEnquiries()}>
                {t("common.retry")}
              </Button>
            </div>
          )}

          {loading ? (
            <div aria-busy="true" className="grid gap-4 md:grid-cols-2">
              <div className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
              <div className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--sand-dark)] bg-[var(--offwhite)]/60 p-10 text-center text-sm text-[var(--muted)]">
              {t("admin.enquiriesEmpty")}
            </div>
          ) : (
            <div
              data-testid="admin-enquiries-grid"
              className="grid gap-4 md:grid-cols-2"
            >
              {filteredItems.map((enq) => {
                const style = enquiryStatusStyles(enq.status);
                return (
                  <article
                    key={enq.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--sand-dark)]/85 bg-[var(--offwhite)]/45 p-5"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--charcoal)]">{enq.name}</p>
                          <p className="inline-flex items-center gap-1 truncate text-xs text-[var(--muted)]">
                            <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{enq.email}</span>
                          </p>
                        </div>

                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
                            style.pill
                          )}
                        >
                          <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} aria-hidden="true" />
                          <span>{style.label}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Link
                          href={`/artisans/${enq.sellerSlug}`}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold text-[var(--forest)] ring-1 ring-[var(--sand-dark)] hover:underline"
                        >
                          <Store className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{enq.sellerShopName}</span>
                          <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </Link>

                        {enq.productTitle && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sand)] px-2.5 py-1 font-medium text-[var(--charcoal)]">
                            <Package className="h-3 w-3 shrink-0 text-[var(--clay-strong)]" aria-hidden="true" />
                            <span className="truncate">{enq.productTitle}</span>
                          </span>
                        )}
                      </div>

                      <div className="rounded-xl border border-[var(--sand-dark)]/70 bg-white p-3.5 text-sm text-[var(--charcoal)]">
                        <p className="whitespace-pre-line leading-relaxed">{enq.message}</p>
                      </div>

                      {enq.reply ? (
                        <div className="rounded-xl border border-[var(--green)]/25 bg-[var(--green)]/10 p-3.5 text-xs text-[var(--charcoal)]">
                          <p className="inline-flex items-center gap-1 font-bold text-[var(--green-strong)]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Response sent</span>
                          </p>
                          <p className="mt-1 whitespace-pre-line leading-relaxed">{enq.reply}</p>
                        </div>
                      ) : (
                        <p className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
                          <Clock className="h-3.5 w-3.5 text-[var(--clay-strong)]" aria-hidden="true" />
                          <span>Awaiting artisan studio response</span>
                        </p>
                      )}

                      <div className="space-y-2 rounded-xl border border-[var(--sand-dark)]/70 bg-white p-3">
                        <label
                          htmlFor={`admin-enq-reply-${enq.id}`}
                          className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]"
                        >
                          Admin support reply / escalation
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <input
                            id={`admin-enq-reply-${enq.id}`}
                            type="text"
                            value={replyDrafts[enq.id] ?? ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                            }
                            placeholder="Send admin response to customer..."
                            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--sand-dark)] px-2.5 text-xs text-[var(--charcoal)]"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === enq.id || !(replyDrafts[enq.id] ?? "").trim()}
                            onClick={() =>
                              void updateEnquiry(enq, {
                                reply: (replyDrafts[enq.id] ?? "").trim(),
                                status: "ANSWERED",
                              })
                            }
                          >
                            Reply
                          </Button>
                          {enq.status !== "CLOSED" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busyId === enq.id}
                              onClick={() => void updateEnquiry(enq, { status: "CLOSED" })}
                            >
                              Close
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busyId === enq.id}
                              onClick={() => void updateEnquiry(enq, { status: "OPEN" })}
                            >
                              Reopen
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-[var(--sand-dark)]/60 pt-2.5 text-[11px] text-[var(--muted)]">
                      Received {formatEatDateTime(new Date(enq.createdAt))} EAT
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
