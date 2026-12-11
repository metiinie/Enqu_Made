"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Camera, CheckCircle2, FileText, ShieldCheck, Trash2, Upload, User } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button, buttonVariants } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  CategoryItem,
  DocumentKind,
  MySellerApplicationDto,
  SellerDocumentSummaryDto,
  SellerProfileDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { resolveUploadContentType, uploadSignedFile } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const sellerApplySchema = z.object({
  ownerFullName: z.string().trim().max(160).optional(),
  shopName: z.string().trim().min(2, "Shop name must be at least 2 characters.").max(160),
  contactPhone: z.string().trim().max(32).optional(),
  city: z.string().trim().min(2, "City is required.").max(100),
  region: z.string().trim().max(100).optional(),
  workshopAddress: z.string().trim().max(255).optional(),
  yearsExperience: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        if (!/^\d+$/.test(val)) return false;
        const parsed = Number.parseInt(val, 10);
        return parsed >= 0 && parsed <= 100;
      },
      { message: "Enter years of experience between 0 and 100." }
    )
    .optional(),
  bio: z.string().trim().min(10, "Share at least 10 characters about your craft.").max(2000),
  contactPreference: z.string().trim().max(120).optional(),
  nationalIdNumber: z.string().trim().max(64).optional(),
  businessLicenseNumber: z.string().trim().max(64).optional(),
});

type SellerApplyFormValues = z.infer<typeof sellerApplySchema>;

interface UploadedDoc {
  kind: DocumentKind;
  fileKey: string;
  fileName: string;
  sizeBytes: number;
}

const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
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

  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [docs, setDocs] = useState<UploadedDoc[]>([]);
  const [keptExistingDocs, setKeptExistingDocs] = useState<SellerDocumentSummaryDto[]>([]);
  const [uploadingKind, setUploadingKind] = useState<DocumentKind | null>(null);
  const [docErrors, setDocErrors] = useState<Partial<Record<DocumentKind, string>>>({});
  const [docSummaryError, setDocSummaryError] = useState<string | null>(null);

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
      ownerFullName: "",
      shopName: "",
      contactPhone: "",
      city: "",
      region: "",
      workshopAddress: "",
      yearsExperience: "",
      bio: "",
      contactPreference: "",
      nationalIdNumber: "",
      businessLicenseNumber: "",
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
          const app = appResult.application;
          setExisting(app);
          setProfileImageUrl(app.profileImageUrl ?? null);
          setKeptExistingDocs(app.documents ?? []);
          if (app.status === "APPROVED" && typeof window !== "undefined") {
            window.dispatchEvent(new Event("enku:auth-updated"));
          }
          setSelectedCategories(app.categories.map((c) => c.id));
          reset({
            ownerFullName: app.ownerFullName ?? "",
            shopName: app.shopName,
            contactPhone: app.contactPhone ?? "",
            city: app.city,
            region: app.region ?? "",
            workshopAddress: app.workshopAddress ?? "",
            yearsExperience:
              app.yearsExperience !== null && app.yearsExperience !== undefined
                ? String(app.yearsExperience)
                : "",
            bio: app.bio ?? "",
            contactPreference: app.contactPreference ?? "",
            nationalIdNumber: app.nationalIdNumber ?? "",
            businessLicenseNumber: app.businessLicenseNumber ?? "",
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

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    setPhotoError(null);
    setError(null);

    if (file.size <= 0) {
      setPhotoError("Selected photo is empty. Please choose a valid JPEG, PNG, or WebP image.");
      return;
    }
    const resolvedType = resolveUploadContentType(file);
    if (!ALLOWED_PHOTO_TYPES.has(resolvedType)) {
      setPhotoError(
        `Unsupported photo format (${file.type || file.name}). Upload a JPEG, PNG, or WebP image.`
      );
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError("Seller photo exceeds the 5 MB limit. Please choose a smaller image.");
      return;
    }

    setUploadingPhoto(true);
    try {
      const uploaded = await uploadSignedFile(file, "seller_photo");
      if (!uploaded.publicUrl) {
        throw new ApiError(
          500,
          "UPLOAD_FAILED",
          "Seller photo upload completed without a public image URL."
        );
      }
      setProfileImageUrl(uploaded.publicUrl);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Seller photo upload failed.";
      setPhotoError(msg);
      setError(msg);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleDocFileChange(
    kind: DocumentKind,
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    setDocErrors((prev) => {
      const next = { ...prev };
      delete next[kind];
      return next;
    });
    setDocSummaryError(null);
    setError(null);

    if (file.size <= 0) {
      setDocErrors((prev) => ({
        ...prev,
        [kind]: "Selected file is empty. Please choose a valid JPEG, PNG, WebP, or PDF.",
      }));
      return;
    }
    const resolvedType = resolveUploadContentType(file);
    if (!ALLOWED_DOC_TYPES.has(resolvedType)) {
      setDocErrors((prev) => ({
        ...prev,
        [kind]: `Unsupported file format (${file.type || file.name}). Upload a JPEG, PNG, WebP, or PDF file.`,
      }));
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setDocErrors((prev) => ({
        ...prev,
        [kind]: "File size exceeds the 10 MB limit. Please choose a smaller file.",
      }));
      return;
    }

    setUploadingKind(kind);
    try {
      const uploaded = await uploadSignedFile(file, "seller_document");
      setDocs((prev) => [
        ...prev,
        { kind, fileKey: uploaded.fileKey, fileName: file.name, sizeBytes: file.size },
      ]);
      setDocSummaryError(null);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Document upload failed. Please try again.";
      setDocErrors((prev) => ({ ...prev, [kind]: msg }));
      setError(msg);
    } finally {
      setUploadingKind(null);
    }
  }

  const hasLegacyReusableDocs = Boolean(
    existing && !existing.documents && existing.documentCount > 0
  );
  const totalAttachedDocs = docs.length + keptExistingDocs.length;
  const isSuspended = existing?.status === "SUSPENDED";

  async function onSubmit(values: SellerApplyFormValues) {
    setError(null);
    setCategoryError(null);
    setDocSummaryError(null);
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
    if (totalAttachedDocs === 0 && !hasLegacyReusableDocs) {
      const missingMsg = "Upload at least one verification document (ID or business license).";
      setDocSummaryError(missingMsg);
      setError(missingMsg);
      return;
    }

    const yearsExpTrimmed = values.yearsExperience?.trim() ?? "";
    const yearsExperience = yearsExpTrimmed ? Number.parseInt(yearsExpTrimmed, 10) : null;

    const payload: Record<string, unknown> = {
      shopName: values.shopName,
      city: values.city,
      region: values.region || null,
      bio: values.bio,
      categoryIds: selectedCategories,
      contactPreference: values.contactPreference || null,
      ownerFullName: values.ownerFullName || null,
      contactPhone: values.contactPhone || null,
      workshopAddress: values.workshopAddress || null,
      nationalIdNumber: values.nationalIdNumber || null,
      businessLicenseNumber: values.businessLicenseNumber || null,
      yearsExperience,
      profileImageUrl,
      documents: docs.map((d) => ({
        kind: d.kind,
        fileKey: d.fileKey,
        originalFilename: d.fileName,
      })),
    };

    if (existing?.documents) {
      payload.keepDocumentIds = keptExistingDocs.map((d) => d.id);
    }

    try {
      const created = await apiFetch<SellerProfileDto>("/api/v1/sellers/apply", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setExisting(created);
      setDocs([]);
      setKeptExistingDocs(created.documents ?? []);
      setDocErrors({});
      setDocSummaryError(null);
      setCategoryError(null);
      setSubmitted(true);
      showActionToast({
        dedupeKey: "seller-apply",
        title: "Seller application submitted!",
        message: `${created.shopName} has been sent to ENQU MADE admins for verification.`,
      });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("enku:auth-updated"));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit application.");
    }
  }

  function renderDocSlot({
    kind,
    title,
    hint,
    buttonLabel,
    inputId,
    extraField,
  }: {
    kind: DocumentKind;
    title: string;
    hint: string;
    buttonLabel: string;
    inputId: string;
    extraField?: React.ReactNode;
  }) {
    const slotUploaded = docs.filter((d) => d.kind === kind);
    const slotExisting = keptExistingDocs.filter((d) => d.kind === kind);
    const slotError = docErrors[kind];
    const isBusy = uploadingKind === kind;

    return (
      <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[var(--charcoal)]">{title}</p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">{hint}</p>
          </div>
          <span className="rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--charcoal)] tabular-nums">
            {slotUploaded.length + slotExisting.length} file(s)
          </span>
        </div>

        {extraField}

        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor={inputId}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-[var(--charcoal)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{isBusy ? t("sellerApply.uploading") : buttonLabel}</span>
            <input
              id={inputId}
              type="file"
              aria-label={buttonLabel}
              accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
              disabled={uploadingKind !== null || totalAttachedDocs >= 10 || isSuspended}
              onChange={(e) => void handleDocFileChange(kind, e)}
              className="sr-only"
            />
          </label>
        </div>

        {slotError && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs font-medium text-[var(--danger)]"
          >
            {slotError}
          </div>
        )}

        {(slotExisting.length > 0 || slotUploaded.length > 0) && (
          <ul className="space-y-2 pt-1">
            {slotExisting.map((doc) => (
              <li
                key={doc.id}
                className="flex items-center justify-between gap-2 rounded-md border border-[var(--sand-dark)] bg-[var(--offwhite)] px-3 py-2 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileText
                    className="h-4 w-4 shrink-0 text-[var(--forest)]"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {doc.originalFilename || `${doc.kind} on file`} (saved)
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove saved ${doc.originalFilename || doc.kind}`}
                  onClick={() =>
                    setKeptExistingDocs((prev) => prev.filter((item) => item.id !== doc.id))
                  }
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--sand)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}

            {slotUploaded.map((doc) => (
              <li
                key={doc.fileKey}
                className="flex items-center justify-between gap-2 rounded-md border border-[var(--green-strong)]/25 bg-[var(--green)]/5 px-3 py-2 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[var(--green-strong)]"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {doc.fileName} ({formatFileSize(doc.sizeBytes)})
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${doc.fileName}`}
                  onClick={() => {
                    setDocSummaryError(null);
                    setDocs((prev) => prev.filter((item) => item.fileKey !== doc.fileKey));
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
    );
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
        className="space-y-6 rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8"
      >
        {/* Seller / Maker Photo */}
        <div className="rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)]/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-[var(--sand-dark)] bg-white">
              {profileImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profileImageUrl}
                  alt="Seller portrait preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[var(--muted)]">
                  <User className="h-8 w-8" aria-hidden="true" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-semibold text-[var(--charcoal)]">
                {t("sellerApply.photoLabel")}
              </p>
              <p className="text-xs text-[var(--muted)]">{t("sellerApply.photoHint")}</p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label
                  htmlFor="apply-seller-photo"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-[var(--sand-dark)] bg-white px-3.5 text-xs font-semibold text-[var(--charcoal)] hover:bg-[var(--sand)]"
                >
                  <Camera className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                  <span>
                    {uploadingPhoto
                      ? t("sellerApply.uploadingPhoto")
                      : t("sellerApply.uploadPhotoBtn")}
                  </span>
                  <input
                    id="apply-seller-photo"
                    type="file"
                    aria-label={t("sellerApply.uploadPhotoBtn")}
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    disabled={uploadingPhoto || isSuspended}
                    onChange={(e) => void handlePhotoChange(e)}
                    className="sr-only"
                  />
                </label>

                {profileImageUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setProfileImageUrl(null)}
                  >
                    {t("sellerApply.removePhotoBtn")}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {photoError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs font-medium text-[var(--danger)]"
            >
              {photoError}
            </div>
          )}
        </div>

        {/* Maker & Studio Identity */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="apply-owner-name"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("sellerApply.ownerFullNameLabel")}
            </label>
            <input
              id="apply-owner-name"
              type="text"
              placeholder={t("sellerApply.ownerFullNamePlaceholder")}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("ownerFullName")}
            />
          </div>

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
        </div>

        {/* Contact & Experience */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="apply-contact-phone"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("sellerApply.contactPhoneLabel")}
            </label>
            <input
              id="apply-contact-phone"
              type="tel"
              placeholder={t("sellerApply.contactPhonePlaceholder")}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("contactPhone")}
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
              placeholder="e.g. Phone, Telegram, Email"
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("contactPreference")}
            />
          </div>

          <div>
            <label
              htmlFor="apply-years-exp"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("sellerApply.yearsExperienceLabel")}
            </label>
            <input
              id="apply-years-exp"
              type="number"
              min={0}
              max={100}
              inputMode="numeric"
              aria-invalid={Boolean(errors.yearsExperience)}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("yearsExperience")}
            />
            {errors.yearsExperience && (
              <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                {errors.yearsExperience.message}
              </p>
            )}
          </div>
        </div>

        {/* Workshop Location */}
        <div className="grid gap-4 sm:grid-cols-2">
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
        </div>

        <div>
          <label
            htmlFor="apply-workshop-address"
            className="block text-sm font-medium text-[var(--charcoal)]"
          >
            {t("sellerApply.workshopAddressLabel")}
          </label>
          <input
            id="apply-workshop-address"
            type="text"
            placeholder={t("sellerApply.workshopAddressPlaceholder")}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
            {...register("workshopAddress")}
          />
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

        {/* Separate Private Verification Document Uploads */}
        <div className="rounded-xl bg-[var(--sand)]/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--charcoal)]">
              <ShieldCheck className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
              <span>{t("sellerApply.docsLabel")}</span>
            </p>
            <span className="text-xs font-semibold text-[var(--muted)] tabular-nums">
              {totalAttachedDocs} / 10
            </span>
          </div>
          <p className="text-xs text-[var(--muted)]">{t("sellerApply.docsHint")}</p>

          {hasLegacyReusableDocs && existing && docs.length === 0 && (
            <p className="text-xs text-[var(--charcoal)]/80">
              {t("sellerApply.existingDocsNote", { count: existing.documentCount })}
            </p>
          )}

          {docSummaryError && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2 text-xs font-medium text-[var(--danger)]"
            >
              {docSummaryError}
            </div>
          )}

          <div className="space-y-3">
            {renderDocSlot({
              kind: "ID",
              title: t("sellerApply.nationalIdSection"),
              hint: t("sellerApply.nationalIdHint"),
              buttonLabel: t("sellerApply.uploadNationalIdBtn"),
              inputId: "apply-doc-national-id",
              extraField: (
                <div>
                  <label
                    htmlFor="apply-national-id-number"
                    className="block text-xs font-medium text-[var(--charcoal)]"
                  >
                    {t("sellerApply.nationalIdNumberLabel")}
                  </label>
                  <input
                    id="apply-national-id-number"
                    type="text"
                    className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
                    {...register("nationalIdNumber")}
                  />
                </div>
              ),
            })}

            {renderDocSlot({
              kind: "BUSINESS_LICENSE",
              title: t("sellerApply.businessLicenseSection"),
              hint: t("sellerApply.businessLicenseHint"),
              buttonLabel: t("sellerApply.uploadBusinessLicenseBtn"),
              inputId: "apply-doc-business-license",
              extraField: (
                <div>
                  <label
                    htmlFor="apply-business-license-number"
                    className="block text-xs font-medium text-[var(--charcoal)]"
                  >
                    {t("sellerApply.businessLicenseNumberLabel")}
                  </label>
                  <input
                    id="apply-business-license-number"
                    type="text"
                    className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
                    {...register("businessLicenseNumber")}
                  />
                </div>
              ),
            })}

            {renderDocSlot({
              kind: "OTHER",
              title: t("sellerApply.otherDocSection"),
              hint: t("sellerApply.otherDocHint"),
              buttonLabel: t("sellerApply.uploadOtherDocBtn"),
              inputId: "apply-doc-other",
            })}
          </div>
        </div>

        <Button
          type="submit"
          disabled={isSubmitting || uploadingPhoto || uploadingKind !== null || isSuspended}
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
