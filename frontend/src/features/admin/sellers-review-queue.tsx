"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  LayoutGrid,
  LayoutList,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  Store,
  UserCheck,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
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
type ViewMode = "table" | "grid";

const STATUS_OPTIONS: Array<{ value: SellerStatus | ""; label: string }> = [
  { value: "", label: t("admin.filterAllStatuses") },
  { value: "PENDING", label: "Pending" },
  { value: "NEEDS_INFO", label: "Needs Info" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "SUSPENDED", label: "Suspended" },
];

function statusPillStyles(status: SellerStatus): {
  pill: string;
  dot: string;
  label: string;
} {
  switch (status) {
    case "APPROVED":
      return {
        pill: "border-[var(--green)]/25 bg-[var(--green)]/12 text-[var(--green-strong)]",
        dot: "bg-[var(--green-strong)]",
        label: "Approved",
      };
    case "PENDING":
      return {
        pill: "border-[var(--gold)]/45 bg-[var(--gold)]/18 text-[var(--charcoal)]",
        dot: "bg-[var(--gold)]",
        label: "Pending",
      };
    case "NEEDS_INFO":
      return {
        pill: "border-[var(--clay)]/35 bg-[var(--clay)]/12 text-[var(--clay-strong)]",
        dot: "bg-[var(--clay)]",
        label: "Needs Info",
      };
    case "REJECTED":
    case "SUSPENDED":
      return {
        pill: "border-[var(--danger)]/30 bg-[var(--danger)]/10 text-[var(--danger)]",
        dot: "bg-[var(--danger)]",
        label: status === "REJECTED" ? "Rejected" : "Suspended",
      };
    default:
      return {
        pill: "border-[var(--sand-dark)] bg-[var(--sand)] text-[var(--charcoal)]",
        dot: "bg-[var(--muted)]",
        label: status,
      };
  }
}

function StatusPill({ status }: { status: SellerStatus }) {
  const styles = statusPillStyles(status);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        styles.pill
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", styles.dot)} aria-hidden="true" />
      <span>{styles.label}</span>
    </span>
  );
}

function getDocumentLabel(kind: string): string {
  if (kind === "ID") return "National / Fayda ID";
  if (kind === "BUSINESS_LICENSE") return "Business License";
  return "Craft / Guild Certificate";
}

function isLikelyPdfDocument(doc: AdminSellerDto["documents"][number]): boolean {
  const filename = (doc.originalFilename ?? "").toLowerCase();
  const signed = (doc.signedUrl ?? "").toLowerCase();
  return filename.endsWith(".pdf") || signed.includes(".pdf");
}

interface DocumentViewerState {
  sellerId: string;
  sellerShopName: string;
  doc: AdminSellerDto["documents"][number];
  signedUrl: string;
  blobUrl: string | null;
  mimeType: string | null;
  loading: boolean;
  loadError: string | null;
}

function VerificationDocumentCard({
  sellerId,
  sellerShopName,
  doc,
  onPreview,
}: {
  sellerId: string;
  sellerShopName: string;
  doc: AdminSellerDto["documents"][number];
  onPreview: () => void;
}) {
  const label = getDocumentLabel(doc.kind);
  const isPdf = isLikelyPdfDocument(doc);
  const contentUrl = `/api/v1/admin/sellers/${sellerId}/documents/${doc.id}/content`;
  const [imgSrc, setImgSrc] = useState(contentUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgSrc(`/api/v1/admin/sellers/${sellerId}/documents/${doc.id}/content`);
    setImgFailed(false);
  }, [sellerId, doc.id]);

  return (
    <li className="overflow-hidden rounded-xl border border-[var(--sand-dark)] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sand-dark)]/70 bg-[var(--offwhite)]/70 px-3 py-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-[var(--forest)]">{label}</p>
          {doc.originalFilename && (
            <p className="truncate text-[11px] text-[var(--muted)]">{doc.originalFilename}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onPreview}
            aria-label={`Preview ${label}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[var(--forest)] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--forest-deep)]"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Preview</span>
          </button>
          <a
            href={doc.signedUrl || contentUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${label} in new tab`}
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[var(--sand-dark)] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[var(--charcoal)] hover:bg-[var(--sand)]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open</span>
          </a>
        </div>
      </div>

      {isPdf ? (
        <button
          type="button"
          onClick={onPreview}
          className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-[var(--offwhite)]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--clay)]/12 text-[var(--clay-strong)]">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-[var(--charcoal)]">
              PDF Verification Document
            </span>
            <span className="block text-[11px] text-[var(--muted)]">
              Click Preview to inspect this document inline
            </span>
          </span>
        </button>
      ) : imgFailed ? (
        <div className="space-y-1 px-3.5 py-3 text-xs text-[var(--muted)]">
          <p className="font-medium text-[var(--danger)]">
            Document preview could not be loaded automatically.
          </p>
          <p className="text-[11px]">
            Try clicking Preview or Open above. If it returns 404, ask the seller to re-upload the
            file.
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Inspect full-size ${label} for ${sellerShopName}`}
          className="block w-full bg-[var(--offwhite)]/50 p-2 text-left transition-opacity hover:opacity-95"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imgSrc}
            alt={`${label} for ${sellerShopName}`}
            onError={() => {
              if (imgSrc === contentUrl && doc.signedUrl && doc.signedUrl !== contentUrl) {
                setImgSrc(doc.signedUrl);
              } else {
                setImgFailed(true);
              }
            }}
            className="max-h-44 w-full rounded-lg border border-[var(--sand-dark)]/60 bg-white object-contain"
          />
        </button>
      )}
    </li>
  );
}

export function SellersReviewQueue() {
  const [sellers, setSellers] = useState<AdminSellerDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reports, setReports] = useState<AdminReportsDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<SellerStatus | "">("");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const qParam = new URLSearchParams(window.location.search).get("q");
    if (qParam) setSearchQuery(qParam);
  }, []);
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<DocumentViewerState | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);

  const revokeActiveBlobUrl = useCallback(() => {
    if (activeBlobUrlRef.current && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeActiveBlobUrl();
    };
  }, [revokeActiveBlobUrl]);

  useEffect(() => {
    if (!viewingDoc) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        revokeActiveBlobUrl();
        setViewingDoc(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewingDoc, revokeActiveBlobUrl]);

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

      setSelectedId((prev) => {
        if (prev && sellersData.items.some((item) => item.id === prev)) {
          return prev;
        }
        return sellersData.items[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load seller queue.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    void loadSellers();
  }, [loadSellers]);

  useEffect(() => {
    if (!mobileInspectorOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileInspectorOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileInspectorOpen]);

  const selectedSeller = useMemo(
    () => sellers.find((s) => s.id === selectedId) ?? sellers[0] ?? null,
    [sellers, selectedId]
  );

  async function openVerificationDocument(
    seller: AdminSellerDto,
    doc: AdminSellerDto["documents"][number]
  ) {
    setError(null);
    revokeActiveBlobUrl();
    const contentUrl = `/api/v1/admin/sellers/${seller.id}/documents/${doc.id}/content`;
    setViewingDoc({
      sellerId: seller.id,
      sellerShopName: seller.shopName,
      doc,
      signedUrl: doc.signedUrl || contentUrl,
      blobUrl: null,
      mimeType: isLikelyPdfDocument(doc) ? "application/pdf" : null,
      loading: true,
      loadError: null,
    });

    const signedPromise = apiFetch<{ signedUrl: string }>(
      `/api/v1/admin/sellers/${seller.id}/documents/${doc.id}/url`
    ).catch(() => null);

    try {
      const [signedResult, contentRes] = await Promise.all([
        signedPromise,
        fetch(contentUrl, { credentials: "include", cache: "no-store" }),
      ]);
      const resolvedSignedUrl = signedResult?.signedUrl || doc.signedUrl || contentUrl;

      if (!contentRes.ok) {
        let message = `Document could not be loaded (HTTP ${contentRes.status}).`;
        try {
          const errJson = (await contentRes.json()) as { error?: { message?: string } };
          if (errJson?.error?.message) {
            message = errJson.error.message;
          }
        } catch {
          // keep default status message
        }
        setViewingDoc((prev) =>
          prev && prev.doc.id === doc.id
            ? {
                ...prev,
                signedUrl: resolvedSignedUrl,
                loading: false,
                loadError: message,
              }
            : prev
        );
        return;
      }

      const rawCt = (contentRes.headers.get("content-type") ?? "").split(";")[0]?.trim() || "";
      let previewUrl = resolvedSignedUrl;
      if (typeof URL.createObjectURL === "function") {
        const blob = await contentRes.blob();
        const nextBlobUrl = URL.createObjectURL(blob);
        revokeActiveBlobUrl();
        activeBlobUrlRef.current = nextBlobUrl;
        previewUrl = nextBlobUrl;
      }

      setViewingDoc((prev) =>
        prev && prev.doc.id === doc.id
          ? {
              ...prev,
              signedUrl: resolvedSignedUrl,
              blobUrl: previewUrl,
              mimeType: rawCt || (isLikelyPdfDocument(doc) ? "application/pdf" : "image/jpeg"),
              loading: false,
              loadError: null,
            }
          : prev
      );
    } catch (err) {
      const signedResult = await signedPromise;
      setViewingDoc((prev) =>
        prev && prev.doc.id === doc.id
          ? {
              ...prev,
              signedUrl: signedResult?.signedUrl || doc.signedUrl || contentUrl,
              loading: false,
              loadError:
                err instanceof ApiError
                  ? err.message
                  : "Could not load verification document preview.",
            }
          : prev
      );
    }
  }

  async function decide(seller: AdminSellerDto, decision: DecisionType) {
    const reason = (reasons[seller.id] ?? "").trim();
    if (decision !== "APPROVE" && decision !== "REVERIFY" && decision !== "REINSTATE" && !reason) {
      setError("Enter a note/reason for the seller before submitting this action.");
      return;
    }
    setBusyId(seller.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch<AdminSellerDto>(`/api/v1/admin/sellers/${seller.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: reason || null }),
      });
      setReasons((prev) => {
        const next = { ...prev };
        delete next[seller.id];
        return next;
      });
      const decisionMessage = `Updated ${seller.shopName} (${decision.toLowerCase().replace("_", " ")}).`;
      setNotice(decisionMessage);
      showActionToast({
        dedupeKey: `admin-seller-${seller.id}`,
        title:
          decision === "APPROVE"
            ? "Seller approved!"
            : decision === "REINSTATE"
              ? "Shop reinstated!"
              : decision === "REVERIFY"
                ? "Seller verification refreshed"
                : "Seller decision saved",
        message: decisionMessage,
        tone: decision === "REJECT" || decision === "SUSPEND" ? "warning" : "success",
      });
      setMobileInspectorOpen(false);
      await loadSellers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit seller decision.");
    } finally {
      setBusyId(null);
    }
  }

  function selectSeller(sellerId: string, openDrawerOnMobile = false) {
    setSelectedId(sellerId);
    if (openDrawerOnMobile) {
      setMobileInspectorOpen(true);
    }
  }

  const pendingCount =
    overview?.pendingSellersCount ??
    sellers.filter((s) => s.status === "PENDING").length;
  const approvedCount =
    reports?.approvedSellersCount ?? sellers.filter((s) => s.status === "APPROVED").length;
  const attentionCount = sellers.filter(
    (s) => s.status === "NEEDS_INFO" || s.status === "SUSPENDED" || s.status === "REJECTED"
  ).length;
  const totalStudios = Math.max(total, approvedCount + pendingCount);

  function renderInspectorBody(seller: AdminSellerDto, isMobileSheet = false) {
    const busy = busyId === seller.id;
    const initial = (seller.shopName.trim().charAt(0) || "S").toUpperCase();

    return (
      <div className="flex h-full flex-col">
        {/* Atelier Header Banner */}
        <div className="surface-atelier border-b border-[var(--sand-dark)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {seller.profileImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={seller.profileImageUrl}
                  alt={`${seller.shopName} portrait`}
                  className="h-12 w-12 shrink-0 rounded-2xl object-cover ring-1 ring-[var(--sand-dark)] shadow-xs"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--forest-deep)] font-display text-lg font-bold text-white shadow-xs">
                  {initial}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="truncate font-display text-lg font-semibold text-[var(--forest)]">
                  {seller.shopName}
                </h2>
                <p className="truncate text-xs text-[var(--muted)]">
                  @{seller.slug} · {seller.city}
                  {seller.region ? `, ${seller.region}` : ""}
                </p>
              </div>
            </div>

            {isMobileSheet ? (
              <button
                type="button"
                onClick={() => setMobileInspectorOpen(false)}
                aria-label="Close seller inspector"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : (
              <StatusPill status={seller.status} />
            )}
          </div>

          {isMobileSheet && (
            <div className="mt-3">
              <StatusPill status={seller.status} />
            </div>
          )}
        </div>

        {/* Scrollable Dossier Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Owner & Dates */}
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/70 p-3.5 text-xs">
            <div>
              <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">Owner</dt>
              <dd className="mt-0.5 font-semibold text-[var(--charcoal)]">
                {seller.ownerFullName || seller.applicantName}
              </dd>
            </div>
            <div>
              <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">Applied</dt>
              <dd className="mt-0.5 font-medium text-[var(--charcoal)] tabular-nums">
                {formatEatDate(new Date(seller.appliedAt))}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">Email</dt>
              <dd className="mt-0.5 flex items-center gap-1.5 text-[var(--charcoal)]">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
                <span className="truncate">{seller.applicantEmail}</span>
              </dd>
            </div>
            {seller.contactPhone && (
              <div>
                <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Phone
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--charcoal)] tabular-nums">
                  {seller.contactPhone}
                </dd>
              </div>
            )}
            {seller.yearsExperience !== null && seller.yearsExperience !== undefined && (
              <div>
                <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Experience
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--charcoal)] tabular-nums">
                  {seller.yearsExperience} yr(s)
                </dd>
              </div>
            )}
            {seller.workshopAddress && (
              <div className="col-span-2">
                <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Workshop Address
                </dt>
                <dd className="mt-0.5 text-[var(--charcoal)]">{seller.workshopAddress}</dd>
              </div>
            )}
            {seller.nationalIdNumber && (
              <div>
                <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                  National ID #
                </dt>
                <dd className="mt-0.5 font-mono text-[var(--charcoal)]">
                  {seller.nationalIdNumber}
                </dd>
              </div>
            )}
            {seller.businessLicenseNumber && (
              <div>
                <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Business License #
                </dt>
                <dd className="mt-0.5 font-mono text-[var(--charcoal)]">
                  {seller.businessLicenseNumber}
                </dd>
              </div>
            )}
            {seller.contactPreference && (
              <div className="col-span-2">
                <dt className="font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Contact Preference
                </dt>
                <dd className="mt-0.5 text-[var(--charcoal)]">{seller.contactPreference}</dd>
              </div>
            )}
          </dl>

          {/* Bio */}
          {seller.bio && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Workshop Story
              </p>
              <p className="text-sm leading-relaxed text-[var(--charcoal)]/90">{seller.bio}</p>
            </div>
          )}

          {/* Previous Reason Callout */}
          {seller.statusReason && (
            <div className="rounded-xl border border-[var(--gold)]/60 bg-[var(--gold)]/15 p-3.5 text-xs text-[var(--charcoal)]">
              <p className="font-bold">Previous moderation note</p>
              <p className="mt-1 leading-relaxed">{seller.statusReason}</p>
            </div>
          )}

          {/* Specialties */}
          {seller.categories.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Craft Specialties
              </p>
              <div className="flex flex-wrap gap-1.5">
                {seller.categories.map((cat) => (
                  <span
                    key={cat.id}
                    className="rounded-lg border border-[var(--sand-dark)] bg-[var(--offwhite)] px-2.5 py-1 text-xs font-medium text-[var(--charcoal)]"
                  >
                    {cat.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Verification Documents Vault */}
          <div className="space-y-2 border-t border-[var(--sand-dark)]/70 pt-4">
            <div className="flex items-center justify-between">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Verification Documents</span>
              </p>
              <span className="text-xs font-semibold text-[var(--muted)] tabular-nums">
                {seller.documents.length} file(s)
              </span>
            </div>

            {seller.documents.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--sand-dark)] bg-[var(--offwhite)]/60 p-3 text-xs text-[var(--muted)]">
                No identity or license documents attached.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {seller.documents.map((doc) => (
                  <VerificationDocumentCard
                    key={doc.id}
                    sellerId={seller.id}
                    sellerShopName={seller.shopName}
                    doc={doc}
                    onPreview={() => void openVerificationDocument(seller, doc)}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Sticky Decision Footer */}
        <div className="space-y-3 border-t border-[var(--sand-dark)] bg-[var(--offwhite)]/80 p-5">
          <div>
            <label
              htmlFor={`seller-note-${seller.id}-${isMobileSheet ? "mobile" : "desktop"}`}
              className="block text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]"
            >
              Moderation Note / Reason
            </label>
            <input
              id={`seller-note-${seller.id}-${isMobileSheet ? "mobile" : "desktop"}`}
              type="text"
              aria-label={`Moderation note for ${seller.shopName}`}
              placeholder={t("admin.reasonPlaceholder")}
              value={reasons[seller.id] ?? ""}
              onChange={(e) =>
                setReasons((prev) => ({ ...prev, [seller.id]: e.target.value }))
              }
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {seller.status !== "APPROVED" && seller.status !== "SUSPENDED" && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void decide(seller, "APPROVE")}
                className="flex-1"
              >
                {t("admin.approveSellerBtn")}
              </Button>
            )}

            {seller.status === "SUSPENDED" && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void decide(seller, "REINSTATE")}
                className="flex-1"
              >
                Reinstate shop
              </Button>
            )}

            {(seller.status === "PENDING" || seller.status === "REJECTED") && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void decide(seller, "NEEDS_INFO")}
              >
                {t("admin.needsInfoBtn")}
              </Button>
            )}

            {(seller.status === "PENDING" || seller.status === "NEEDS_INFO") && (
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => void decide(seller, "REJECT")}
              >
                {t("admin.rejectSellerBtn")}
              </Button>
            )}

            {seller.status === "APPROVED" && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void decide(seller, "REVERIFY")}
                  className="flex-1"
                >
                  {t("admin.reverifySellerBtn")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => void decide(seller, "SUSPEND")}
                >
                  {t("admin.suspendSellerBtn")}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Editorial Directory Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[var(--clay-strong)]">
            Artisan Verification &amp; Studio Directory
          </p>
          <h1 className="font-display mt-1 text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.sellersTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.sellersSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="hidden items-center rounded-full border border-[var(--sand-dark)] bg-white p-1 md:inline-flex"
            role="group"
            aria-label="Seller list layout"
          >
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-pressed={viewMode === "table"}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                viewMode === "table"
                  ? "bg-[var(--forest)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--charcoal)]"
              )}
            >
              <LayoutList className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-pressed={viewMode === "grid"}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
                viewMode === "grid"
                  ? "bg-[var(--forest)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--charcoal)]"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cards</span>
            </button>
          </div>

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

      {/* Lightweight Editorial KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setStatusFilter("")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "" ? "border-[var(--forest)]/45 shadow-xs" : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Total Studios</span>
            <Store className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {totalStudios}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("PENDING")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "PENDING"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Pending Review</span>
            <span
              className={cn(
                "h-2.5 w-2.5 rounded-full",
                pendingCount > 0 ? "bg-[var(--gold)]" : "bg-[var(--green)]"
              )}
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--charcoal)] tabular-nums">
            {pendingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("APPROVED")}
          className={cn(
            "rounded-2xl border bg-white p-4 text-left transition-colors hover:border-[var(--forest)]/40",
            statusFilter === "APPROVED"
              ? "border-[var(--forest)]/45 shadow-xs"
              : "border-[var(--sand-dark)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Approved</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--green-strong)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--green-strong)] tabular-nums">
            {approvedCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter("NEEDS_INFO")}
          className={cn(
            "rounded-2xl border bg-[var(--forest-deep)] p-4 text-left text-white transition-opacity hover:opacity-95",
            statusFilter === "NEEDS_INFO" ? "ring-2 ring-[var(--gold)]" : "border-[var(--forest-deep)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/75">Matching Results</span>
            <ShieldAlert className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">{total}</p>
          {attentionCount > 0 && (
            <p className="mt-0.5 text-[11px] text-white/70 tabular-nums">
              {attentionCount} needing info / halted in view
            </p>
          )}
        </button>
      </div>

      {/* Unified Filter Tabs + Search Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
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
                  "min-h-11 rounded-xl px-3.5 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[var(--forest)] text-white shadow-xs"
                    : "text-[var(--muted)] hover:bg-[var(--offwhite)] hover:text-[var(--charcoal)]"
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

        <div className="relative w-full lg:max-w-sm">
          <label htmlFor="seller-search" className="sr-only">
            Search shop, owner, email, or city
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
            placeholder="Search shop, owner, email, or city..."
            className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)]/60 pr-11 pl-10 text-sm text-[var(--charcoal)] placeholder:text-[var(--muted)]/80 focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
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

      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--green)]/35 bg-[var(--green)]/12 px-4 py-3 text-sm font-medium text-[var(--green-strong)]"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--green)]/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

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

      {/* Main Content Area: Loading / Empty / Master-Detail Directory */}
      {loading ? (
        <div className="space-y-3" aria-busy="true">
          <div className="h-14 animate-pulse rounded-2xl bg-[var(--sand)]/60" />
          <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]/45" />
        </div>
      ) : sellers.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-12 text-center shadow-xs">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--forest)]/10 text-[var(--forest)]">
            <Store className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 font-display text-lg font-semibold text-[var(--charcoal)]">
            {t("admin.sellersEmpty")}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--muted)]">
            {statusFilter || searchQuery
              ? "No artisan studios match your current status filter or search query."
              : "New artisan applications and verified studios will appear in this directory."}
          </p>
          {(statusFilter || searchQuery) && (
            <div className="mt-5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setStatusFilter("");
                  setSearchQuery("");
                }}
              >
                Reset filters
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_370px] xl:grid-cols-[minmax(0,1.25fr)_400px]">
          {/* Left Master List: Table (md+) / Cards (mobile or Grid mode) */}
          <div className="min-w-0">
            {viewMode === "table" && (
              <div className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-xs md:block">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--sand-dark)] bg-[var(--offwhite)] text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                        <th className="px-4 py-3.5">Artisan Studio</th>
                        <th className="px-3 py-3.5">Owner</th>
                        <th className="px-3 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-right">Applied</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--sand-dark)]/60">
                      {sellers.map((s) => {
                        const isSelected = selectedSeller?.id === s.id;
                        const initial = (s.shopName.trim().charAt(0) || "S").toUpperCase();
                        const hasNationalId = s.documents.some((d) => d.kind === "ID");
                        const hasBusinessLicense = s.documents.some(
                          (d) => d.kind === "BUSINESS_LICENSE"
                        );
                        return (
                          <tr
                            key={s.id}
                            onClick={() => selectSeller(s.id, true)}
                            className={cn(
                              "cursor-pointer transition-colors",
                              isSelected
                                ? "bg-[var(--sand)]/45"
                                : "hover:bg-[var(--offwhite)]/90"
                            )}
                          >
                            <td className="relative px-4 py-3.5">
                              {isSelected && (
                                <span
                                  className="absolute inset-y-0 left-0 w-1 bg-[var(--forest)]"
                                  aria-hidden="true"
                                />
                              )}
                              <div className="flex items-center gap-3">
                                {s.profileImageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={s.profileImageUrl}
                                    alt={s.shopName}
                                    className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-[var(--sand-dark)]"
                                  />
                                ) : (
                                  <span className="surface-atelier flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--sand-dark)] font-display text-sm font-bold text-[var(--forest)]">
                                    {initial}
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <p className="max-w-[165px] truncate font-semibold text-[var(--charcoal)]">
                                    {s.shopName}
                                  </p>
                                  <p className="inline-flex items-center gap-1 text-xs text-[var(--muted)] whitespace-nowrap">
                                    <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{s.city}</span>
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="max-w-[160px] px-3 py-3.5">
                              <p className="truncate font-medium text-[var(--charcoal)]">
                                {s.applicantName}
                              </p>
                              <p className="truncate text-xs text-[var(--muted)]">
                                {s.applicantEmail}
                              </p>
                            </td>

                            <td className="px-3 py-3.5 whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                <StatusPill status={s.status} />
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)] tabular-nums">
                                    <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                                    {s.documents.length} doc(s)
                                  </span>
                                  {hasNationalId && (
                                    <span className="rounded bg-[var(--forest)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--forest)]">
                                      ID
                                    </span>
                                  )}
                                  {hasBusinessLicense && (
                                    <span className="rounded bg-[var(--gold)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--charcoal)]">
                                      License
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">
                              <p className="text-xs font-medium text-[var(--charcoal)]">
                                {formatEatDate(new Date(s.appliedAt))}
                              </p>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  selectSeller(s.id, true);
                                }}
                                aria-label={`Inspect ${s.shopName}`}
                                className={cn(
                                  "mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold",
                                  isSelected
                                    ? "text-[var(--forest)]"
                                    : "text-[var(--muted)] hover:text-[var(--forest)]"
                                )}
                              >
                                <span>{isSelected ? "Active" : "Review"}</span>
                                <ChevronRight className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Editorial Studio Card Grid (Always shown on mobile, or on desktop when Grid mode selected) */}
            <ul
              className={cn(
                "grid gap-4 sm:grid-cols-2",
                viewMode === "table" ? "md:hidden" : "xl:grid-cols-2"
              )}
            >
              {sellers.map((s) => {
                const isSelected = selectedSeller?.id === s.id;
                const initial = (s.shopName.trim().charAt(0) || "S").toUpperCase();
                return (
                  <li
                    key={s.id}
                    className={cn(
                      "flex flex-col justify-between overflow-hidden rounded-2xl border bg-white transition-all",
                      isSelected
                        ? "border-[var(--forest)] shadow-sm ring-1 ring-[var(--forest)]/25"
                        : "border-[var(--sand-dark)] hover:border-[var(--forest)]/45"
                    )}
                  >
                    <div>
                      <div className="surface-atelier flex items-start justify-between gap-2 border-b border-[var(--sand-dark)]/80 px-4 py-3.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {s.profileImageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={s.profileImageUrl}
                              alt={s.shopName}
                              className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-[var(--sand-dark)]"
                            />
                          ) : (
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--forest-deep)] font-display text-sm font-bold text-white">
                              {initial}
                            </span>
                          )}
                          <div className="min-w-0">
                            <h2 className="truncate font-display text-base font-semibold text-[var(--forest)]">
                              {s.shopName}
                            </h2>
                            <p className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{s.city}</span>
                            </p>
                          </div>
                        </div>
                        <StatusPill status={s.status} />
                      </div>

                      <div className="space-y-3 p-4">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--charcoal)]">
                            <UserCheck
                              className="h-3.5 w-3.5 shrink-0 text-[var(--forest)]"
                              aria-hidden="true"
                            />
                            <span className="truncate">{s.applicantName}</span>
                          </span>
                          <span className="shrink-0 text-[var(--muted)] tabular-nums">
                            {formatEatDate(new Date(s.appliedAt))}
                          </span>
                        </div>

                        {s.bio && (
                          <p className="line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">
                            {s.bio}
                          </p>
                        )}

                        {s.categories.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {s.categories.slice(0, 3).map((c) => (
                              <span
                                key={c.id}
                                className="rounded-md border border-[var(--sand-dark)] bg-[var(--offwhite)] px-2 py-0.5 text-[11px] font-medium text-[var(--charcoal)]"
                              >
                                {c.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-[var(--sand-dark)]/60 bg-[var(--offwhite)]/50 px-4 py-3">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted)] tabular-nums">
                        <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {s.documents.length} doc(s)
                      </span>

                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "primary" : "secondary"}
                        onClick={() => selectSeller(s.id, true)}
                      >
                        Review studio
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Right Sticky Desktop Dossier & Moderation Inspector */}
          {selectedSeller && (
            <aside
              aria-label="Selected seller dossier"
              className="hidden overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-xs lg:sticky lg:top-24 lg:block"
            >
              {renderInspectorBody(selectedSeller, false)}
            </aside>
          )}
        </div>
      )}

      {/* Mobile / Tablet Slide-Over Dossier Sheet */}
      {mobileInspectorOpen && selectedSeller && (
        <div
          className="fixed inset-0 z-50 flex justify-end lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${selectedSeller.shopName}`}
        >
          <div
            className="fixed inset-0 bg-[var(--charcoal)]/55 backdrop-blur-xs"
            onClick={() => setMobileInspectorOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            {renderInspectorBody(selectedSeller, true)}
          </div>
        </div>
      )}

      {/* In-App Verification Document Preview Lightbox */}
      {viewingDoc && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${getDocumentLabel(viewingDoc.doc.kind)} — ${viewingDoc.sellerShopName}`}
        >
          <div
            className="fixed inset-0 bg-[var(--charcoal)]/70 backdrop-blur-xs"
            onClick={() => {
              revokeActiveBlobUrl();
              setViewingDoc(null);
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sand-dark)] bg-[var(--offwhite)] px-4 py-3 sm:px-6">
              <div className="min-w-0">
                <p className="truncate font-display text-base font-semibold text-[var(--forest)]">
                  {getDocumentLabel(viewingDoc.doc.kind)}
                </p>
                <p className="truncate text-xs text-[var(--muted)]">
                  {viewingDoc.sellerShopName}
                  {viewingDoc.doc.originalFilename
                    ? ` · ${viewingDoc.doc.originalFilename}`
                    : ""}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={viewingDoc.signedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--sand-dark)] bg-white px-3 py-2 text-xs font-semibold text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open in new tab</span>
                </a>
                {viewingDoc.blobUrl && (
                  <a
                    href={viewingDoc.blobUrl}
                    download={viewingDoc.doc.originalFilename || `${viewingDoc.doc.kind}.bin`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--sand-dark)] bg-white px-3 py-2 text-xs font-semibold text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    revokeActiveBlobUrl();
                    setViewingDoc(null);
                  }}
                  aria-label="Close document preview"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[var(--offwhite)] p-4">
              {viewingDoc.loading ? (
                <div
                  className="flex h-72 items-center justify-center text-sm text-[var(--muted)]"
                  aria-busy="true"
                >
                  Loading verification document...
                </div>
              ) : viewingDoc.loadError ? (
                <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-[var(--danger)]/35 bg-white p-6 text-center text-sm">
                  <p className="font-semibold text-[var(--danger)]">{viewingDoc.loadError}</p>
                  <p className="text-xs text-[var(--muted)]">
                    If this seller uploaded before storage configuration changed, ask the seller to
                    resubmit their document or try opening the signed link directly.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const seller = sellers.find((s) => s.id === viewingDoc.sellerId);
                        if (seller) void openVerificationDocument(seller, viewingDoc.doc);
                      }}
                    >
                      Retry preview
                    </Button>
                    <a
                      href={viewingDoc.signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--sand-dark)] bg-white px-3 py-2 text-xs font-semibold text-[var(--charcoal)] hover:bg-[var(--sand)]"
                    >
                      Open signed URL
                    </a>
                  </div>
                </div>
              ) : viewingDoc.mimeType?.includes("pdf") && viewingDoc.blobUrl ? (
                <iframe
                  src={viewingDoc.blobUrl}
                  title={`${getDocumentLabel(viewingDoc.doc.kind)} preview`}
                  className="h-[72vh] w-full rounded-xl border border-[var(--sand-dark)] bg-white"
                />
              ) : viewingDoc.blobUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={viewingDoc.blobUrl}
                  alt={`${getDocumentLabel(viewingDoc.doc.kind)} for ${viewingDoc.sellerShopName}`}
                  className="mx-auto max-h-[75vh] w-auto rounded-xl border border-[var(--sand-dark)] bg-white object-contain shadow-xs"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
