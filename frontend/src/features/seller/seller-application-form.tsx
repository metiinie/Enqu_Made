"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Trash2, Upload } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  CategoryItem,
  DocumentKind,
  MySellerApplicationDto,
  SellerProfileDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { resolveUploadContentType, uploadSignedFile } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const sellerApplySchema = z.object({
  shopName: z.string().trim().min(2, "Shop name must be at least 2 characters.").max(160),
  city: z.string().trim().min(2, "City is required.").max(100),
  region: z.string().trim().max(100).optional(),
  bio: z.string().trim().min(10, "Share at least 10 characters about your craft.").max(2000),
  contactPreference: z.string().trim().max(120).optional(),
});

type SellerApplyFormValues = z.infer<typeof sellerApplySchema>;

interface UploadedDoc {
  kind: DocumentKind;
  fileKey: string;
  fileName: string;
  sizeBytes: number;
}

const ALLOWED_DOC_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_DOC_BYTES = 10 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SellerApplicationForm({ categories }: { categories: CategoryItem[] }) {
  const [availableCategories, setAvailableCategories] = useState<CategoryItem[]>(categories);
  const [existing, setExisting] = useState<SellerProfileDto | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(true);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [docKind, setDocKind] = useState<DocumentKind>("ID");
  const [docs, setDocs] = useState<UploadedDoc[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SellerApplyFormValues>({
    resolver: zodResolver(sellerApplySchema),
    defaultValues: {
      shopName: "",
      city: "",
      region: "",
      bio: "",
      contactPreference: "",
    },
  });

  useEffect(() => {
    setAvailableCategories(categories);
  }, [categories]);

  const hasInitialCategories = categories.length > 0;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [appResult, catsResult] = await Promise.all([
          apiFetch<MySellerApplicationDto>("/api/v1/sellers/my-application").catch(() => null),
          !hasInitialCategories
            ? apiFetch<CategoryItem[]>("/api/v1/categories").catch(() => [])
            : Promise.resolve<CategoryItem[]>([]),
        ]);
        if (!active) return;
        if (catsResult.length > 0 && !hasInitialCategories) {
          setAvailableCategories(catsResult);
        }
        if (appResult?.application) {
          setExisting(appResult.application);
          if (
            appResult.application.status === "APPROVED" &&
            typeof window !== "undefined"
          ) {
            window.dispatchEvent(new Event("enku:auth-updated"));
          }
          setSelectedCategories(appResult.application.categories.map((c) => c.id));
          reset({
            shopName: appResult.application.shopName,
            city: appResult.application.city,
            region: appResult.application.region ?? "",
            bio: appResult.application.bio ?? "",
            contactPreference: appResult.application.contactPreference ?? "",
          });
        }
      } finally {
        if (active) setLoadingExisting(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [hasInitialCategories, reset]);

  function toggleCategory(catId: string) {
    setCategoryError(null);
    setSelectedCategories((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  }

  async function handleDocFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    setDocError(null);
    setError(null);

    if (file.size <= 0) {
      setDocError("Selected file is empty. Please choose a valid JPEG, PNG, WebP, or PDF.");
      return;
    }
    const resolvedType = resolveUploadContentType(file);
    if (!ALLOWED_DOC_TYPES.has(resolvedType)) {
      setDocError(
        `Unsupported file format (${file.type || file.name}). Upload a JPEG, PNG, WebP, or PDF file.`
      );
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setDocError("File size exceeds the 10 MB limit. Please choose a smaller file.");
      return;
    }

    setUploadingDoc(true);
    try {
      const uploaded = await uploadSignedFile(file, "seller_document");
      setDocs((prev) => [
        ...prev,
        { kind: docKind, fileKey: uploaded.fileKey, fileName: file.name, sizeBytes: file.size },
      ]);
      setDocError(null);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Document upload failed. Please try again.";
      setDocError(msg);
      setError(msg);
    } finally {
      setUploadingDoc(false);
    }
  }

  const hasReusableDocs = Boolean(existing && existing.documentCount > 0);
  const isSuspended = existing?.status === "SUSPENDED";

  async function onSubmit(values: SellerApplyFormValues) {
    setError(null);
    setCategoryError(null);
    setSubmitted(false);

    if (isSuspended) {
      setError(t("sellerApply.suspendedNotice"));
      return;
    }
    if (selectedCategories.length === 0) {
      const msg = "Select at least one craft category.";
      setCategoryError(msg);
      setError(msg);
      return;
    }
    if (docs.length === 0 && !hasReusableDocs) {
      const missingMsg = "Upload at least one verification document (ID or business license).";
      if (!docError) {
        setDocError(missingMsg);
      }
      setError(missingMsg);
      return;
    }

    try {
      const created = await apiFetch<SellerProfileDto>("/api/v1/sellers/apply", {
        method: "POST",
        body: JSON.stringify({
          shopName: values.shopName,
          city: values.city,
          region: values.region || null,
          bio: values.bio,
          categoryIds: selectedCategories,
          contactPreference: values.contactPreference || null,
          documents: docs.map((d) => ({ kind: d.kind, fileKey: d.fileKey })),
        }),
      });
      setExisting(created);
      setDocs([]);
      setDocError(null);
      setCategoryError(null);
      setSubmitted(true);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("enku:auth-updated"));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit application.");
    }
  }

  if (loadingExisting) {
    return <div className="h-40 animate-pulse rounded-2xl bg-[var(--sand)]" aria-busy="true" />;
  }

  if (existing?.status === "APPROVED") {
    return (
      <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8 space-y-4">
        <p className="text-sm font-medium text-[var(--green-strong)]">
          {t("sellerApply.alreadyApproved")} ({existing.shopName})
        </p>
        <Link href="/seller" className={cn(buttonVariants({ variant: "primary" }))}>
          {t("nav.sellerDashboard")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!submitted && existing?.status === "PENDING" && (
        <div
          role="status"
          className="rounded-xl border border-[var(--gold)] bg-[var(--gold)]/20 p-4 text-sm font-medium text-[var(--charcoal)]"
        >
          {t("sellerApply.pendingNotice")} ({existing.shopName})
        </div>
      )}

      {existing?.status === "NEEDS_INFO" && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--gold)] bg-[var(--gold)]/25 p-4 text-sm text-[var(--charcoal)]"
        >
          <p className="font-bold">{t("sellerApply.needsInfoNotice")}</p>
          {existing.statusReason && <p className="mt-1">{existing.statusReason}</p>}
        </div>
      )}

      {existing?.status === "REJECTED" && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <p className="font-bold">{t("sellerApply.rejectedNotice")}</p>
          {existing.statusReason && <p className="mt-1">{existing.statusReason}</p>}
        </div>
      )}

      {isSuspended && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <p className="font-bold">{t("sellerApply.suspendedNotice")}</p>
          {existing?.statusReason && <p className="mt-1">{existing.statusReason}</p>}
        </div>
      )}

      {submitted && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[var(--green-strong)]/30 bg-[var(--green)]/10 p-4 text-sm font-medium text-[var(--green-strong)]"
        >
          {t("sellerApply.submittedSuccess")}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="space-y-5 rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="apply-shop-name"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("sellerApply.shopNameLabel")}
            </label>
            <input
              id="apply-shop-name"
              type="text"
              aria-invalid={Boolean(errors.shopName)}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("shopName")}
            />
            {errors.shopName && (
              <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                {errors.shopName.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="apply-city"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("sellerApply.cityLabel")}
            </label>
            <input
              id="apply-city"
              type="text"
              aria-invalid={Boolean(errors.city)}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("city")}
            />
            {errors.city && (
              <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                {errors.city.message}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="apply-region"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("sellerApply.regionLabel")}
            </label>
            <input
              id="apply-region"
              type="text"
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("region")}
            />
          </div>

          <div>
            <label
              htmlFor="apply-contact"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("sellerApply.contactPrefLabel")}
            </label>
            <input
              id="apply-contact"
              type="text"
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("contactPreference")}
            />
          </div>
        </div>

        <div>
          <label htmlFor="apply-bio" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("sellerApply.bioLabel")}
          </label>
          <textarea
            id="apply-bio"
            rows={4}
            aria-invalid={Boolean(errors.bio)}
            className="mt-1 w-full rounded-md border border-[var(--charcoal)]/25 bg-white p-3 text-sm"
            {...register("bio")}
          />
          {errors.bio && (
            <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
              {errors.bio.message}
            </p>
          )}
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-[var(--charcoal)]">
            {t("sellerApply.categoriesLabel")}
          </legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {availableCategories.map((cat) => {
              const checked = selectedCategories.includes(cat.id);
              return (
                <label
                  key={cat.id}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-[var(--sand-dark)] px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(cat.id)}
                    className="h-4 w-4 accent-[var(--clay)]"
                  />
                  <span>{cat.name}</span>
                </label>
              );
            })}
          </div>
          {categoryError && (
            <p role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">
              {categoryError}
            </p>
          )}
        </fieldset>

        {/* Private document upload */}
        <div className="rounded-xl bg-[var(--sand)]/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-[var(--charcoal)]">
              {t("sellerApply.docsLabel")}
            </p>
            <span className="text-xs font-semibold text-[var(--muted)] tabular-nums">
              {docs.length} / 5
            </span>
          </div>
          <p className="text-xs text-[var(--muted)]">{t("sellerApply.docsHint")}</p>
          {hasReusableDocs && existing && docs.length === 0 && (
            <p className="text-xs text-[var(--charcoal)]/80">
              {t("sellerApply.existingDocsNote", { count: existing.documentCount })}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="doc-kind-select" className="sr-only">
              {t("sellerApply.docKindLabel")}
            </label>
            <select
              id="doc-kind-select"
              value={docKind}
              onChange={(e) => setDocKind(e.target.value as DocumentKind)}
              className="h-11 rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
            >
              <option value="ID">National / Kebele ID</option>
              <option value="BUSINESS_LICENSE">Business License</option>
              <option value="OTHER">Other Craft Verification</option>
            </select>

            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-[var(--charcoal)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>
                {uploadingDoc ? t("sellerApply.uploading") : t("sellerApply.uploadDocBtn")}
              </span>
              <input
                type="file"
                aria-label={t("sellerApply.uploadDocBtn")}
                accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
                disabled={uploadingDoc || docs.length >= 5 || isSuspended}
                onChange={(e) => void handleDocFileChange(e)}
                className="sr-only"
              />
            </label>
          </div>

          {docError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs font-medium text-[var(--danger)]"
            >
              {docError}
            </div>
          )}

          {docs.length > 0 && (
            <ul className="space-y-2 pt-2">
              {docs.map((doc, idx) => (
                <li
                  key={doc.fileKey}
                  className="flex items-center justify-between gap-2 rounded-md border border-[var(--green-strong)]/25 bg-white px-3 py-2 text-xs"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-[var(--green-strong)]"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      <strong>{doc.kind}:</strong> {doc.fileName} ({formatFileSize(doc.sizeBytes)})
                    </span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${doc.fileName}`}
                    onClick={() => {
                      setDocError(null);
                      setDocs((prev) => prev.filter((_, i) => i !== idx));
                    }}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--sand)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Button
          type="submit"
          disabled={isSubmitting || uploadingDoc || isSuspended}
          className="w-full sm:w-auto"
        >
          {isSubmitting
            ? t("sellerApply.submitting")
            : existing
              ? t("sellerApply.resubmitBtn")
              : t("sellerApply.submitBtn")}
        </Button>
      </form>
    </div>
  );
}
