"use client";

import { useEffect, useState } from "react";
import { Trash2, Upload } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  CategoryItem,
  DocumentKind,
  MySellerApplicationDto,
  SellerProfileDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { uploadSignedFile } from "@/lib/uploads";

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
}

export function SellerApplicationForm({ categories }: { categories: CategoryItem[] }) {
  const [existing, setExisting] = useState<SellerProfileDto | null>(null);
  const [loadingExisting, setLoadingExisting] = useState(true);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [docKind, setDocKind] = useState<DocumentKind>("ID");
  const [docs, setDocs] = useState<UploadedDoc[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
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
    let active = true;
    async function load() {
      try {
        const res = await apiFetch<MySellerApplicationDto>("/api/v1/sellers/my-application");
        if (!active) return;
        if (res.application) {
          setExisting(res.application);
          setSelectedCategories(res.application.categories.map((c) => c.id));
          reset({
            shopName: res.application.shopName,
            city: res.application.city,
            region: res.application.region ?? "",
            bio: res.application.bio ?? "",
            contactPreference: res.application.contactPreference ?? "",
          });
        }
      } catch {
        // Ignore initial load failure; form remains usable
      } finally {
        if (active) setLoadingExisting(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [reset]);

  function toggleCategory(catId: string) {
    setSelectedCategories((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  }

  async function handleDocFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadingDoc(true);
    setError(null);
    try {
      const uploaded = await uploadSignedFile(file, "seller_document");
      setDocs((prev) => [
        ...prev,
        { kind: docKind, fileKey: uploaded.fileKey, fileName: file.name },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Document upload failed.");
    } finally {
      setUploadingDoc(false);
    }
  }

  const hasReusableDocs = Boolean(existing && existing.documentCount > 0);

  async function onSubmit(values: SellerApplyFormValues) {
    setError(null);
    setSubmitted(false);
    if (selectedCategories.length === 0) {
      setError("Select at least one craft category.");
      return;
    }
    if (docs.length === 0 && !hasReusableDocs) {
      setError("Upload at least one verification document (ID or business license).");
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
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit application.");
    }
  }

  if (loadingExisting) {
    return <div className="h-40 animate-pulse rounded-2xl bg-[var(--sand)]" aria-busy="true" />;
  }

  return (
    <div className="space-y-6">
      {existing?.status === "PENDING" && (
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
            {categories.map((cat) => {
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
        </fieldset>

        {/* Private document upload */}
        <div className="rounded-xl bg-[var(--sand)]/60 p-4 space-y-3">
          <p className="text-sm font-medium text-[var(--charcoal)]">{t("sellerApply.docsLabel")}</p>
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
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={uploadingDoc || docs.length >= 5}
                onChange={(e) => void handleDocFileChange(e)}
                className="sr-only"
              />
            </label>
          </div>

          {docs.length > 0 && (
            <ul className="space-y-2 pt-2">
              {docs.map((doc, idx) => (
                <li
                  key={doc.fileKey}
                  className="flex items-center justify-between rounded-md bg-white px-3 py-2 text-xs"
                >
                  <span>
                    <strong>{doc.kind}:</strong> {doc.fileName}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${doc.fileName}`}
                    onClick={() => setDocs((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex h-8 w-8 items-center justify-center rounded text-[var(--danger)] hover:bg-[var(--sand)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Button type="submit" disabled={isSubmitting || uploadingDoc} className="w-full sm:w-auto">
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
