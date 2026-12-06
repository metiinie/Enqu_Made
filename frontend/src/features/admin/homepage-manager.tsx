"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  FeatureType,
  HomepageFeatureDto,
  PublicArtisanSummaryDto,
  PublicProductListDto,
  PublicProductSummaryDto,
} from "@/lib/auth-types";
import { t } from "@/lib/i18n";

export function HomepageCurationManager() {
  const [features, setFeatures] = useState<HomepageFeatureDto[]>([]);
  const [products, setProducts] = useState<PublicProductSummaryDto[]>([]);
  const [artisans, setArtisans] = useState<PublicArtisanSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [featureType, setFeatureType] = useState<FeatureType>("PRODUCT");
  const [refId, setRefId] = useState("");
  const [bannerTitle, setBannerTitle] = useState("");
  const [bannerSubtitle, setBannerSubtitle] = useState("");
  const [bannerCtaLabel, setBannerCtaLabel] = useState("Explore");
  const [bannerCtaHref, setBannerCtaHref] = useState("/shop");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [featRows, prodData, artisanRows] = await Promise.all([
        apiFetch<HomepageFeatureDto[]>("/api/v1/admin/homepage"),
        apiFetch<PublicProductListDto>("/api/v1/products?limit=60"),
        apiFetch<PublicArtisanSummaryDto[]>("/api/v1/artisans?limit=60"),
      ]);
      setFeatures(featRows);
      setProducts(prodData.items);
      setArtisans(artisanRows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load homepage curation.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (featureType === "BANNER" && !bannerTitle.trim()) {
      setError("Banner title is required.");
      return;
    }
    if (featureType !== "BANNER" && !refId.trim()) {
      setError("Select or enter a target ID to feature.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiFetch<HomepageFeatureDto>("/api/v1/admin/homepage", {
        method: "POST",
        body: JSON.stringify({
          type: featureType,
          refId: featureType === "BANNER" ? null : refId.trim(),
          payload:
            featureType === "BANNER"
              ? {
                  title: bannerTitle.trim(),
                  subtitle: bannerSubtitle.trim() || undefined,
                  ctaLabel: bannerCtaLabel.trim() || undefined,
                  ctaHref: bannerCtaHref.trim() || undefined,
                }
              : null,
          isActive: true,
        }),
      });
      setFeatures((prev) => [...prev, created]);
      setRefId("");
      setBannerTitle("");
      setBannerSubtitle("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to add homepage item.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(item: HomepageFeatureDto) {
    setBusyId(item.id);
    setError(null);
    try {
      const updated = await apiFetch<HomepageFeatureDto>(`/api/v1/admin/homepage/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      setFeatures((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to update item.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeFeature(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch<void>(`/api/v1/admin/homepage/${id}`, { method: "DELETE" });
      setFeatures((prev) => prev.filter((f) => f.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to delete item.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.homepageTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.homepageSubtitle")}</p>
      </div>

      <form
        onSubmit={(e) => void handleAdd(e)}
        className="space-y-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-5 shadow-sm"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="hp-type" className="block text-sm font-medium text-[var(--charcoal)]">
              Feature type
            </label>
            <select
              id="hp-type"
              value={featureType}
              onChange={(e) => {
                setFeatureType(e.target.value as FeatureType);
                setRefId("");
              }}
              className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            >
              <option value="PRODUCT">Featured Product</option>
              <option value="ARTISAN">Featured Artisan</option>
              <option value="BANNER">Promotional Banner</option>
            </select>
          </div>

          {featureType === "PRODUCT" && (
            <div>
              <label
                htmlFor="hp-product"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                Published product
              </label>
              <select
                id="hp-product"
                value={refId}
                onChange={(e) => setRefId(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              >
                <option value="">Select product...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.sellerShopName})
                  </option>
                ))}
              </select>
            </div>
          )}

          {featureType === "ARTISAN" && (
            <div>
              <label
                htmlFor="hp-artisan"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                Approved artisan
              </label>
              <select
                id="hp-artisan"
                value={refId}
                onChange={(e) => setRefId(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              >
                <option value="">Select artisan...</option>
                {artisans.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.shopName} ({a.city})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {featureType === "BANNER" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hp-banner-title"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                Banner title
              </label>
              <input
                id="hp-banner-title"
                type="text"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              />
            </div>

            <div>
              <label
                htmlFor="hp-banner-subtitle"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                Subtitle (optional)
              </label>
              <input
                id="hp-banner-subtitle"
                type="text"
                value={bannerSubtitle}
                onChange={(e) => setBannerSubtitle(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              />
            </div>

            <div>
              <label
                htmlFor="hp-banner-cta-label"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                CTA label
              </label>
              <input
                id="hp-banner-cta-label"
                type="text"
                value={bannerCtaLabel}
                onChange={(e) => setBannerCtaLabel(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              />
            </div>

            <div>
              <label
                htmlFor="hp-banner-cta-href"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                CTA link path
              </label>
              <input
                id="hp-banner-cta-href"
                type="text"
                value={bannerCtaHref}
                onChange={(e) => setBannerCtaHref(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              />
            </div>
          </div>
        )}

        <Button type="submit" disabled={submitting}>
          {submitting ? t("admin.savingAction") : "Add to homepage"}
        </Button>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : features.length === 0 ? (
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-8 text-center text-sm text-[var(--charcoal)]/75">
          {t("admin.homepageEmpty")}
        </div>
      ) : (
        <ul className="space-y-3">
          {features.map((f) => {
            const busy = busyId === f.id;
            return (
              <li
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-4 shadow-sm"
              >
                <div>
                  <span className="rounded-md bg-[var(--sand)] px-2.5 py-0.5 font-mono text-xs font-semibold">
                    {f.type}
                  </span>
                  <p className="mt-1 text-sm font-medium text-[var(--charcoal)]">
                    {f.type === "BANNER"
                      ? String(f.payload?.title ?? "Banner")
                      : `Ref: ${f.refId ?? ""}`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void toggleActive(f)}
                  >
                    {f.isActive ? t("admin.deactivateAction") : t("admin.enableAction")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => void removeFeature(f.id)}
                  >
                    {t("seller.deleteAction")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
