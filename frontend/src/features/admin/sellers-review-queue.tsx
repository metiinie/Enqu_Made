"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  MapPin,
  RefreshCw,
  Search,
  Store,
  UserCheck,
  X,
} from "lucide-react";

import { Badge, Count, Meter } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AdminOverview,
  AdminReportsDto,
  AdminSellerDto,
  AdminSellerListDto,
  SellerStatus,
} from "@/lib/auth-types";
import { formatEatDate } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type DecisionType = "APPROVE" | "NEEDS_INFO" | "REJECT" | "SUSPEND" | "REINSTATE" | "REVERIFY";

const STATUS_OPTIONS: Array<{ value: SellerStatus | ""; label: string }> = [
  { value: "", label: t("admin.filterAllStatuses") },
  { value: "PENDING", label: "Pending" },
  { value: "NEEDS_INFO", label: "Needs Info" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "SUSPENDED", label: "Suspended" },
];

function sellerBadgeTone(
  status: SellerStatus
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "APPROVED":
      return "success";
    case "PENDING":
    case "NEEDS_INFO":
      return "warning";
    case "REJECTED":
    case "SUSPENDED":
      return "danger";
    default:
      return "neutral";
  }
}

export function SellersReviewQueue() {
  const [sellers, setSellers] = useState<AdminSellerDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reports, setReports] = useState<AdminReportsDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<SellerStatus | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadSellers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", "100");

      const [sellersData, overviewData, reportsData] = await Promise.all([
        apiFetch<AdminSellerListDto>(`/api/v1/admin/sellers?${params.toString()}`),
        apiFetch<AdminOverview>("/api/v1/admin/overview").catch(() => null),
        apiFetch<AdminReportsDto>("/api/v1/admin/reports").catch(() => null),
      ]);
      setSellers(sellersData.items);
      setTotal(sellersData.total);
      if (overviewData) setOverview(overviewData);
      if (reportsData) setReports(reportsData);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load seller queue.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    void loadSellers();
  }, [loadSellers]);

  async function openVerificationDocument(sellerId: string, docId: string) {
    setError(null);
    try {
      const signed = await apiFetch<{ signedUrl: string }>(
        `/api/v1/admin/sellers/${sellerId}/documents/${docId}/url`
      );
      window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not open verification document.");
    }
  }

  async function decide(sellerId: string, decision: DecisionType) {
    const reason = (reasons[sellerId] ?? "").trim();
    if (decision !== "APPROVE" && decision !== "REVERIFY" && decision !== "REINSTATE" && !reason) {
      setError("Enter a note/reason for the seller before submitting this action.");
      return;
    }
    setBusyId(sellerId);
    setError(null);
    try {
      await apiFetch<AdminSellerDto>(`/api/v1/admin/sellers/${sellerId}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: reason || null }),
      });
      setReasons((prev) => {
        const next = { ...prev };
        delete next[sellerId];
        return next;
      });
      await loadSellers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit seller decision.");
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount =
    overview?.pendingSellersCount ??
    sellers.filter((s) => s.status === "PENDING" || s.status === "NEEDS_INFO").length;
  const approvedCount =
    reports?.approvedSellersCount ?? sellers.filter((s) => s.status === "APPROVED").length;
  const sellersWithDocs = sellers.filter((s) => s.documents.length > 0).length;
  const docCoverage = sellers.length > 0 ? sellersWithDocs / sellers.length : 0;

  return (
    <div className="enku-stage enku-admin-stage space-y-6">
      {/* Executive Command Header (matches Admin Overview) */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            {t("admin.shellTitle")}
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.sellersTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.sellersSubtitle")}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin"
            className={buttonVariants({ variant: "secondary", size: "sm" })}
          >
            {t("admin.navOverview")}
          </Link>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void loadSellers()}
            disabled={loading}
          >
            <RefreshCw
              className={cn("mr-1.5 h-4 w-4", loading && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* StageShow Ruled-Bento Seller Telemetry & Filter Window */}
      <section className="enku-admin-window">
        <div className="enku-admin-window__chrome">
          <div className="flex items-center gap-2.5">
            <span className="enku-admin-window__dots" aria-hidden="true">
              <span className="enku-admin-window__dot" />
              <span className="enku-admin-window__dot" />
              <span className="enku-admin-window__dot" />
            </span>
            <Store className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[var(--charcoal)]">
              Enku Made · Artisan Verification &amp; Studio Directory
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={pendingCount > 0 ? "warning" : "success"}>
              {pendingCount > 0 ? `${pendingCount} pending review` : "Queue clear"}
            </Badge>
            <Badge tone="neutral">{total} matching</Badge>
          </div>
        </div>

        <div className="enku-admin-bento rounded-none border-0 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatusFilter("PENDING")}
            className="enku-admin-bento__cell text-left transition-colors hover:bg-[var(--offwhite)]"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Pending Verification
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
              <Count value={pendingCount} duration={360} />
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {pendingCount > 0 ? "Click to review pending queue" : "All applications reviewed"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("APPROVED")}
            className="enku-admin-bento__cell text-left transition-colors hover:bg-[var(--offwhite)]"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Approved Studios
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
              <Count value={approvedCount} duration={360} />
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Active verified Ethiopian workshops
            </p>
          </button>

          <div className="enku-admin-bento__cell enku-admin-bento__cell--tint">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Document Coverage
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-[var(--forest)] tabular-nums">
              {sellersWithDocs}/{sellers.length}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Meter value={docCoverage} tone="success" className="h-1.5 flex-1" />
              <span className="text-[11px] font-semibold text-[var(--muted)] tabular-nums">
                {Math.round(docCoverage * 100)}%
              </span>
            </div>
          </div>

          <div className="enku-admin-bento__cell enku-admin-bento__cell--forest">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/75">
              Current View
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              <Count value={sellers.length} duration={360} />
            </p>
            <p className="mt-1 text-xs text-white/75">
              Filter: {statusFilter || t("admin.filterAllStatuses")}
            </p>
          </div>
        </div>

        {/* Status Pills & Search Toolbar */}
        <div className="flex flex-col gap-3 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/70 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="no-scrollbar flex flex-wrap gap-1.5"
            role="group"
            aria-label="Seller status filter"
          >
            {STATUS_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value || "ALL"}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  aria-pressed={active}
                  className={cn(
                    "min-h-11 rounded-full px-3.5 text-xs font-semibold transition-colors",
                    active
                      ? "bg-[var(--forest)] text-white shadow-xs"
                      : "border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <label htmlFor="seller-status-filter" className="sr-only">
            {t("admin.filterAllStatuses")}
          </label>
          <select
            id="seller-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as SellerStatus | "")}
            className="sr-only"
          >
            <option value="">{t("admin.filterAllStatuses")}</option>
            <option value="PENDING">PENDING</option>
            <option value="NEEDS_INFO">NEEDS_INFO</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>

          <div className="relative w-full lg:max-w-xs">
            <label htmlFor="seller-search" className="sr-only">
              Search shops, applicants, or city
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
              aria-hidden="true"
            />
            <input
              id="seller-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shop, applicant, or city..."
              className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white pr-9 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear seller search"
                className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--sand)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadSellers()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="enku-admin-window h-44 animate-pulse bg-[var(--sand)]/60"
            />
          ))}
        </div>
      ) : sellers.length === 0 ? (
        <section className="enku-admin-window">
          <div className="enku-admin-window__chrome">
            <div className="flex items-center gap-2.5">
              <span className="enku-admin-window__dots" aria-hidden="true">
                <span className="enku-admin-window__dot" />
                <span className="enku-admin-window__dot" />
                <span className="enku-admin-window__dot" />
              </span>
              <span className="text-xs font-semibold text-[var(--muted)]">
                Verification Queue
              </span>
            </div>
            <Badge tone="neutral">0 results</Badge>
          </div>
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--forest)]/10 text-[var(--forest)]">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-[var(--charcoal)]">{t("admin.sellersEmpty")}</p>
            {(statusFilter || searchQuery) && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setStatusFilter("");
                  setSearchQuery("");
                }}
              >
                Show all sellers
              </Button>
            )}
          </div>
        </section>
      ) : (
        <ul className="space-y-5">
          {sellers.map((s) => {
            const busy = busyId === s.id;
            const shopInitial = (s.shopName.trim().charAt(0) || "S").toUpperCase();

            return (
              <li key={s.id} className="enku-admin-window">
                {/* StageShow Window Chrome Header */}
                <div className="enku-admin-window__chrome">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="enku-admin-window__dots" aria-hidden="true">
                      <span className="enku-admin-window__dot" />
                      <span className="enku-admin-window__dot" />
                      <span className="enku-admin-window__dot" />
                    </span>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--forest)] text-xs font-bold text-white">
                      {shopInitial}
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-base font-semibold text-[var(--forest)]">
                        {s.shopName}
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {s.city}
                        {s.region ? `, ${s.region}` : ""}
                      </span>
                    </span>
                    <Badge tone={sellerBadgeTone(s.status)}>{s.status}</Badge>
                  </div>
                </div>

                {/* Ruled 2-Column Content & Decision Body */}
                <div className="grid divide-y divide-[var(--sand-dark)] lg:grid-cols-[1.25fr_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
                  {/* Left: Applicant Metadata, Bio, Categories & Docs */}
                  <div className="space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--charcoal)]">
                        <UserCheck className="h-3.5 w-3.5 text-[var(--forest)]" aria-hidden="true" />
                        <span>{s.applicantName}</span>
                        <span className="text-[var(--muted)]">({s.applicantEmail})</span>
                      </span>
                      <span className="tabular-nums">
                        Applied {formatEatDate(new Date(s.appliedAt))}
                      </span>
                    </div>

                    {s.bio && (
                      <p className="text-sm leading-relaxed text-[var(--charcoal)]/85">{s.bio}</p>
                    )}

                    {s.statusReason && (
                      <div className="rounded-xl border border-[var(--gold)]/60 bg-[var(--gold)]/12 px-3.5 py-2.5 text-xs text-[var(--charcoal)]">
                        <span className="font-semibold">Previous decision note:</span>{" "}
                        {s.statusReason}
                      </div>
                    )}

                    {s.categories.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {s.categories.map((c) => (
                          <span
                            key={c.id}
                            className="rounded-full border border-[var(--sand-dark)] bg-[var(--offwhite)] px-2.5 py-0.5 text-xs font-medium text-[var(--charcoal)]"
                          >
                            {c.name}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Private verification documents (audited short-lived signed URLs) */}
                    <div className="space-y-2 border-t border-[var(--sand-dark)]/60 pt-3">
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Verification Documents ({s.documents.length})</span>
                      </p>
                      {s.documents.length === 0 ? (
                        <p className="text-xs text-[var(--muted)]">No documents uploaded.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {s.documents.map((doc) => (
                            <button
                              key={doc.id}
                              type="button"
                              onClick={() => void openVerificationDocument(s.id, doc.id)}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] px-3.5 py-1.5 text-xs font-semibold text-[var(--forest)] transition-colors hover:bg-[var(--sand)]"
                            >
                              <span>View {doc.kind}</span>
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Decision Console */}
                  <div className="flex flex-col justify-between gap-4 bg-[var(--offwhite)]/55 p-5">
                    <div className="space-y-2">
                      <label
                        htmlFor={`seller-note-${s.id}`}
                        className="block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]"
                      >
                        Moderation Note / Reason
                      </label>
                      <input
                        id={`seller-note-${s.id}`}
                        type="text"
                        aria-label={`Moderation note for ${s.shopName}`}
                        placeholder={t("admin.reasonPlaceholder")}
                        value={reasons[s.id] ?? ""}
                        onChange={(e) =>
                          setReasons((prev) => ({ ...prev, [s.id]: e.target.value }))
                        }
                        className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {s.status !== "APPROVED" && s.status !== "SUSPENDED" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void decide(s.id, "APPROVE")}
                        >
                          {t("admin.approveSellerBtn")}
                        </Button>
                      )}

                      {s.status === "SUSPENDED" && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() => void decide(s.id, "REINSTATE")}
                        >
                          Reinstate shop
                        </Button>
                      )}

                      {(s.status === "PENDING" || s.status === "REJECTED") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void decide(s.id, "NEEDS_INFO")}
                        >
                          {t("admin.needsInfoBtn")}
                        </Button>
                      )}

                      {(s.status === "PENDING" || s.status === "NEEDS_INFO") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          disabled={busy}
                          onClick={() => void decide(s.id, "REJECT")}
                        >
                          {t("admin.rejectSellerBtn")}
                        </Button>
                      )}

                      {s.status === "APPROVED" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void decide(s.id, "REVERIFY")}
                          >
                            {t("admin.reverifySellerBtn")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() => void decide(s.id, "SUSPEND")}
                          >
                            {t("admin.suspendSellerBtn")}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
