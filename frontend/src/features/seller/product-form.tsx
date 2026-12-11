"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Camera, Info, Trash2, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { CategoryItem, PublicSettingsDto, SellerProductDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import {
  computeCommissionMinor,
  computeListingPriceMinor,
  etb,
  formatCommissionPercent,
  formatMinorForInput,
  parseEtbToMinor,
} from "@/lib/money";
import { uploadSignedFile } from "@/lib/uploads";

interface DraftImage {
  url: string;
  alt: string;
}

export function ProductForm({ productId }: { productId?: string }) {
  const router = useRouter();
  const isEditing = Boolean(productId);

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<{ status: string; reason: string | null } | null>(
    null
  );
  const [productSlug, setProductSlug] = useState<string | null>(null);
  const [productsRequireReview, setProductsRequireReview] = useState<boolean | null>(null);
  const [commissionBps, setCommissionBps] = useState<number | null>(null);

  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [priceEtb, setPriceEtb] = useState("");
  const [stock, setStock] = useState("1");
  const [leadTimeDays, setLeadTimeDays] = useState("");
  const [description, setDescription] = useState("");
  const [materials, setMaterials] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [images, setImages] = useState<DraftImage[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [cats, publicSettings] = await Promise.all([
          apiFetch<CategoryItem[]>("/api/v1/categories"),
          apiFetch<PublicSettingsDto>("/api/v1/settings/public").catch(() => null),
        ]);
        if (!active) return;
        setCategories(cats);
        if (typeof publicSettings?.productsRequireReview === "boolean") {
          setProductsRequireReview(publicSettings.productsRequireReview);
        }
        if (typeof publicSettings?.commissionBps === "number") {
          setCommissionBps(publicSettings.commissionBps);
        }
        if (!productId && cats[0]) {
          setCategoryId(cats[0].id);
        }

        if (productId) {
          const prod = await apiFetch<SellerProductDto>(`/api/v1/seller/products/${productId}`);
          if (!active) return;
          setTitle(prod.title);
          setCategoryId(prod.categoryId);
          setPriceEtb(formatMinorForInput(prod.basePriceMinor ?? prod.priceMinor));
          if (typeof prod.commissionBps === "number" && publicSettings?.commissionBps === undefined) {
            setCommissionBps(prod.commissionBps);
          }
          setStock(String(prod.stock));
          setLeadTimeDays(prod.leadTimeDays ? String(prod.leadTimeDays) : "");
          setDescription(prod.description);
          setMaterials(prod.materials ?? "");
          setDimensions(prod.dimensions ?? "");
          setImages(prod.images.map((img) => ({ url: img.url, alt: img.alt ?? "" })));
          setStatusInfo({ status: prod.status, reason: prod.statusReason });
          setProductSlug(prod.slug);
        }
      } catch (err) {
        if (active) setError(err instanceof ApiError ? err.message : "Failed to load product.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [productId]);

  async function handleImageUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadingImage(true);
    setError(null);
    try {
      const uploaded = await uploadSignedFile(file, "product_image");
      if (!uploaded.publicUrl) {
        throw new ApiError(
          500,
          "UPLOAD_FAILED",
          "Photo upload completed without a public image URL."
        );
      }
      setImages((prev) => [...prev, { url: uploaded.publicUrl!, alt: "" }]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Photo upload failed.");
    } finally {
      setUploadingImage(false);
    }
  }

  async function saveProduct(submitForPublish: boolean) {
    setError(null);
    if (title.trim().length < 2) {
      setError("Product title must be at least 2 characters.");
      return;
    }
    if (!categoryId) {
      setError("Select a category.");
      return;
    }
    if (description.trim().length < 10) {
      setError("Description must be at least 10 characters.");
      return;
    }

    let priceMinor: number;
    try {
      priceMinor = parseEtbToMinor(priceEtb);
    } catch (parseErr) {
      setError(parseErr instanceof Error ? parseErr.message : "Enter a valid ETB price.");
      return;
    }

    const parsedStock = Number(stock);
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setError("Stock must be a whole non-negative integer.");
      return;
    }

    let parsedLeadTimeDays: number | null = null;
    if (leadTimeDays.trim() !== "") {
      const n = Number(leadTimeDays.trim());
      if (!Number.isInteger(n) || n < 1 || n > 60) {
        setError("Preparation days must be a whole integer between 1 and 60, or left blank.");
        return;
      }
      parsedLeadTimeDays = n;
    }

    const imagePayload = images.map((img, idx) => ({
      url: img.url,
      alt: img.alt.trim() || null,
      position: idx,
    }));

    if (submitForPublish && imagePayload.length === 0) {
      setError("Add at least one product image before publishing.");
      return;
    }

    setSubmitting(true);
    try {
      let saved: SellerProductDto;
      if (isEditing && productId) {
        const updated = await apiFetch<SellerProductDto>(`/api/v1/seller/products/${productId}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim(),
            categoryId,
            description: description.trim(),
            materials: materials.trim() || null,
            dimensions: dimensions.trim() || null,
            priceMinor,
            stock: parsedStock,
            leadTimeDays: parsedLeadTimeDays,
            clearLeadTime: parsedLeadTimeDays === null,
            images: imagePayload,
          }),
        });
        if (submitForPublish && statusInfo?.status === "PAUSED") {
          saved = await apiFetch<SellerProductDto>(`/api/v1/seller/products/${productId}/resume`, {
            method: "POST",
          });
        } else if (submitForPublish && statusInfo?.status !== "PUBLISHED") {
          saved = await apiFetch<SellerProductDto>(`/api/v1/seller/products/${productId}/publish`, {
            method: "POST",
          });
        } else {
          saved = updated;
        }
      } else {
        saved = await apiFetch<SellerProductDto>("/api/v1/seller/products", {
          method: "POST",
          body: JSON.stringify({
            title: title.trim(),
            categoryId,
            description: description.trim(),
            materials: materials.trim() || null,
            dimensions: dimensions.trim() || null,
            priceMinor,
            stock: parsedStock,
            leadTimeDays: parsedLeadTimeDays,
            images: imagePayload,
            submitForPublish,
          }),
        });
      }
      showActionToast({
        dedupeKey: "seller-product-save",
        title:
          saved.status === "PUBLISHED"
            ? "Product published!"
            : saved.status === "PENDING_REVIEW"
              ? "Product submitted for review"
              : "Product draft saved",
        message: `"${saved.title}" was saved successfully.`,
      });
      const nextQuery = new URLSearchParams({
        submitted: saved.status,
        ...(saved.slug ? { slug: saved.slug } : {}),
      });
      router.push(`/seller/products?${nextQuery.toString()}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to save product.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div
        className="h-56 animate-pulse rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)]"
        aria-busy="true"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
          {isEditing ? t("seller.editProductTitle") : t("seller.newProductTitle")}
        </h1>
      </div>

      {/* Photography guidance from docs/DESIGN.md */}
      <div className="flex items-start gap-3 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--seller-accent)] text-[var(--seller-ink)]">
          <Camera className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-bold text-[var(--seller-ink)]">
            {t("seller.photoGuidanceTitle")}
          </p>
          <p className="mt-0.5 text-xs text-[var(--seller-muted-text)]">
            {t("seller.photoGuidanceBody")}
          </p>
        </div>
      </div>

      {statusInfo?.reason && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <strong>{statusInfo.status}:</strong> {statusInfo.reason}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void saveProduct(false);
        }}
        className="enku-seller-window space-y-5 p-6 sm:p-8"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="prod-title"
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              {t("seller.productTitleLabel")}
            </label>
            <input
              id="prod-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
          </div>

          <div>
            <label
              htmlFor="prod-category"
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              {t("seller.productCategoryLabel")}
            </label>
            <select
              id="prod-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="prod-price"
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              {t("seller.productPriceLabel")}
            </label>
            <input
              id="prod-price"
              type="text"
              inputMode="decimal"
              placeholder="e.g. 1250"
              value={priceEtb}
              onChange={(e) => setPriceEtb(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
            <p className="mt-1 text-xs text-[var(--seller-muted-text)]">
              {t("seller.productPriceHint", {
                rate: formatCommissionPercent(commissionBps ?? 500),
              })}
            </p>
          </div>

          <div>
            <label
              htmlFor="prod-stock"
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              {t("seller.productStockLabel")}
            </label>
            <input
              id="prod-stock"
              type="number"
              min={0}
              step={1}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
          </div>
        </div>

        {(() => {
          const activeBps = commissionBps ?? 500;
          let previewBaseMinor: number | null = null;
          try {
            const candidate = parseEtbToMinor(priceEtb);
            if (candidate > 0) previewBaseMinor = candidate;
          } catch {
            previewBaseMinor = null;
          }
          if (previewBaseMinor === null) return null;
          const previewFeeMinor = computeCommissionMinor(previewBaseMinor, activeBps);
          const previewListingMinor = computeListingPriceMinor(previewBaseMinor, activeBps);
          return (
            <div className="grid gap-3 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)]/60 p-3.5 text-xs sm:grid-cols-3">
              <div>
                <p className="text-[var(--seller-muted-text)]">
                  {t("seller.productCommissionPreviewBase")}
                </p>
                <p className="mt-0.5 font-bold text-[var(--seller-ink)] tabular-nums">
                  {etb(previewBaseMinor)}
                </p>
              </div>
              <div>
                <p className="text-[var(--seller-muted-text)]">
                  {t("seller.productCommissionPreviewFee", {
                    rate: formatCommissionPercent(activeBps),
                  })}
                </p>
                <p className="mt-0.5 font-bold text-[var(--seller-ink)] tabular-nums">
                  +{etb(previewFeeMinor)}
                </p>
              </div>
              <div>
                <p className="text-[var(--seller-muted-text)]">
                  {t("seller.productCommissionPreviewListing")}
                </p>
                <p className="mt-0.5 text-sm font-bold text-[var(--seller-ink)] tabular-nums">
                  {etb(previewListingMinor)}
                </p>
              </div>
            </div>
          );
        })()}

        <div>
          <label
            htmlFor="prod-lead-time"
            className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
          >
            {t("seller.productLeadTimeLabel")}
          </label>
          <input
            id="prod-lead-time"
            type="number"
            min={1}
            max={60}
            step={1}
            placeholder="Leave blank if ready to ship"
            value={leadTimeDays}
            onChange={(e) => setLeadTimeDays(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)] sm:max-w-xs"
          />
        </div>

        <div>
          <label
            htmlFor="prod-desc"
            className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
          >
            {t("seller.productDescLabel")}
          </label>
          <textarea
            id="prod-desc"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="prod-materials"
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              {t("seller.productMaterialsLabel")}
            </label>
            <input
              id="prod-materials"
              type="text"
              value={materials}
              onChange={(e) => setMaterials(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
          </div>

          <div>
            <label
              htmlFor="prod-dimensions"
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              {t("seller.productDimensionsLabel")}
            </label>
            <input
              id="prod-dimensions"
              type="text"
              value={dimensions}
              onChange={(e) => setDimensions(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
          </div>
        </div>

        {/* Multi-image uploader */}
        <div className="space-y-3 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-[var(--seller-ink)]">
              {t("seller.productImagesLabel")}
            </p>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[var(--seller-ink)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90">
              <Upload className="h-4 w-4 text-[var(--seller-accent)]" aria-hidden="true" />
              <span>{uploadingImage ? t("sellerApply.uploading") : "Add photo"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                disabled={uploadingImage || images.length >= 8}
                onChange={(e) => void handleImageUpload(e)}
                className="sr-only"
              />
            </label>
          </div>

          {images.length > 0 && (
            <ul className="space-y-2 pt-2">
              {images.map((img, idx) => (
                <li
                  key={`${img.url}-${idx}`}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3 sm:flex-row sm:items-center"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.alt || title || "Product photo"}
                    className="h-16 w-16 rounded-lg object-cover"
                  />
                  <input
                    type="text"
                    aria-label={`Alt text for photo ${idx + 1}`}
                    placeholder={t("seller.imageAltPlaceholder")}
                    value={img.alt}
                    onChange={(e) =>
                      setImages((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, alt: e.target.value } : item))
                      )
                    }
                    className="h-10 flex-1 rounded-xl border border-[var(--seller-border)] px-3 text-xs text-[var(--seller-ink)]"
                  />
                  <button
                    type="button"
                    aria-label={`Remove photo ${idx + 1}`}
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--danger)] hover:bg-[var(--seller-bg)]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {(statusInfo?.status === "PUBLISHED" || productsRequireReview !== null) && (
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-bg)] p-4 text-xs text-[var(--seller-ink)]">
            <div className="flex items-start gap-2.5">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--seller-info-text)]"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                {isEditing && statusInfo?.status === "PUBLISHED"
                  ? t("seller.publishedKeepLiveHint")
                  : productsRequireReview
                    ? t("seller.reviewRequiredHint")
                    : t("seller.directPublishHint")}
              </p>
            </div>
            {isEditing && statusInfo?.status === "PUBLISHED" && productSlug && (
              <Link
                href={`/products/${productSlug}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--seller-surface)] px-3 py-1.5 font-semibold text-[var(--seller-ink)] ring-1 ring-[var(--seller-border)] hover:bg-[var(--seller-accent)]"
              >
                <span>{t("seller.viewLiveLink")}</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          <Button
            type="submit"
            variant="secondary"
            disabled={submitting || uploadingImage}
            className="border-[var(--seller-border)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
          >
            {isEditing ? t("seller.saveChangesBtn") : t("seller.saveDraftBtn")}
          </Button>
          {!(isEditing && statusInfo?.status === "PUBLISHED") && (
            <Button
              type="button"
              variant="primary"
              disabled={submitting || uploadingImage}
              onClick={() => void saveProduct(true)}
              className="bg-[var(--seller-ink)] text-white hover:opacity-90"
            >
              {isEditing && statusInfo?.status === "PAUSED"
                ? t("seller.resumeAction")
                : t("seller.submitPublishBtn")}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
