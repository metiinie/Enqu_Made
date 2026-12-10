"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  ImageIcon,
  LayoutTemplate,
  MapPin,
  Megaphone,
  Plus,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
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
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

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

  const lookups = useMemo(() => {
    const productById = new Map(products.map((p) => [p.id, p]));
    const artisanById = new Map(artisans.map((a) => [a.id, a]));
    const banners = features.filter((f) => f.type === "BANNER");
    const productPins = features.filter((f) => f.type === "PRODUCT");
    const artisanPins = features.filter((f) => f.type === "ARTISAN");
    const otherPins = features.filter(
      (f) => f.type !== "BANNER" && f.type !== "PRODUCT" && f.type !== "ARTISAN"
    );
    const activeCount = features.filter((f) => f.isActive).length;
    return { productById, artisanById, banners, productPins, artisanPins, otherPins, activeCount };
  }, [features, products, artisans]);

  const draftProduct = featureType === "PRODUCT" && refId ? lookups.productById.get(refId) : null;
  const draftArtisan = featureType === "ARTISAN" && refId ? lookups.artisanById.get(refId) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.homepageTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.homepageSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">
            <Sparkles className="mr-1 h-3 w-3" aria-hidden="true" />
            {lookups.activeCount} active slots
          </Badge>
          <Badge tone="neutral">{lookups.banners.length} banners</Badge>
          <Badge tone="neutral">{lookups.productPins.length} pieces</Badge>
          <Badge tone="neutral">{lookups.artisanPins.length} studios</Badge>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadData()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* Two-Pane Storefront Wireframe Composer */}
      <div className="grid items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Left: Pin Slot Composer */}
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="enku-admin-window enku-stage enku-admin-stage lg:sticky lg:top-20"
        >
          <div className="enku-admin-window__chrome">
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                Pin Storefront Slot
              </h2>
            </div>
            <Badge tone="neutral">Live Composer</Badge>
          </div>

          <div className="space-y-4 p-5">
            {/* Visual Type Segmented Control */}
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Slot Format
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--offwhite)] p-1 ring-1 ring-[var(--sand-dark)]">
                {(
                  [
                    { type: "PRODUCT", label: "Piece", icon: ShoppingBag },
                    { type: "ARTISAN", label: "Studio", icon: Store },
                    { type: "BANNER", label: "Banner", icon: Megaphone },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = featureType === item.type;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => {
                        setFeatureType(item.type);
                        setRefId("");
                      }}
                      className={cn(
                        "flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors",
                        active
                          ? "bg-[var(--forest)] text-white shadow-xs"
                          : "text-[var(--charcoal)] hover:bg-[var(--sand)]"
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="hp-type" className="block text-xs font-semibold text-[var(--muted)]">
                Feature type
              </label>
              <select
                id="hp-type"
                value={featureType}
                onChange={(e) => {
                  setFeatureType(e.target.value as FeatureType);
                  setRefId("");
                }}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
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
                  className="block text-xs font-semibold text-[var(--muted)]"
                >
                  Published product
                </label>
                <select
                  id="hp-product"
                  value={refId}
                  onChange={(e) => setRefId(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                >
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.sellerShopName})
                    </option>
                  ))}
                </select>

                {draftProduct && (
                  <div className="mt-3 flex items-center gap-3 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] p-3">
                    {draftProduct.primaryImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={draftProduct.primaryImageUrl}
                        alt={draftProduct.title}
                        className="h-12 w-12 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[var(--sand)] text-[var(--muted)]">
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--charcoal)]">
                        {draftProduct.title}
                      </p>
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        {draftProduct.sellerShopName} ·{" "}
                        {etb(draftProduct.listingPriceMinor ?? draftProduct.priceMinor)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {featureType === "ARTISAN" && (
              <div>
                <label
                  htmlFor="hp-artisan"
                  className="block text-xs font-semibold text-[var(--muted)]"
                >
                  Approved artisan
                </label>
                <select
                  id="hp-artisan"
                  value={refId}
                  onChange={(e) => setRefId(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                >
                  <option value="">Select artisan...</option>
                  {artisans.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.shopName} ({a.city})
                    </option>
                  ))}
                </select>

                {draftArtisan && (
                  <div className="mt-3 flex items-center gap-3 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] p-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--forest)] font-display text-sm font-bold text-white">
                      {draftArtisan.shopName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[var(--charcoal)]">
                        {draftArtisan.shopName}
                      </p>
                      <p className="truncate text-[11px] text-[var(--muted)]">
                        {draftArtisan.city} · {draftArtisan.completedSalesCount} sales
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {featureType === "BANNER" && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="hp-banner-title"
                    className="block text-xs font-semibold text-[var(--muted)]"
                  >
                    Banner title
                  </label>
                  <input
                    id="hp-banner-title"
                    type="text"
                    value={bannerTitle}
                    onChange={(e) => setBannerTitle(e.target.value)}
                    placeholder="e.g. Meskel Woven Collection"
                    className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="hp-banner-subtitle"
                    className="block text-xs font-semibold text-[var(--muted)]"
                  >
                    Subtitle (optional)
                  </label>
                  <input
                    id="hp-banner-subtitle"
                    type="text"
                    value={bannerSubtitle}
                    onChange={(e) => setBannerSubtitle(e.target.value)}
                    placeholder="Handspun Dorze & Gamo textiles"
                    className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="hp-banner-cta-label"
                      className="block text-xs font-semibold text-[var(--muted)]"
                    >
                      CTA label
                    </label>
                    <input
                      id="hp-banner-cta-label"
                      type="text"
                      value={bannerCtaLabel}
                      onChange={(e) => setBannerCtaLabel(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="hp-banner-cta-href"
                      className="block text-xs font-semibold text-[var(--muted)]"
                    >
                      CTA link path
                    </label>
                    <input
                      id="hp-banner-cta-href"
                      type="text"
                      value={bannerCtaHref}
                      onChange={(e) => setBannerCtaHref(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3 font-mono text-xs text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
                    />
                  </div>
                </div>

                {/* Live Mini Banner Mockup */}
                <div className="rounded-xl bg-[var(--forest-deep)] p-4 text-white">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--gold)]">
                    Banner Preview
                  </p>
                  <p className="mt-1 font-display text-base font-semibold">
                    {bannerTitle.trim() || "Your Promotional Headline"}
                  </p>
                  <p className="mt-0.5 text-xs text-white/75">
                    {bannerSubtitle.trim() || "Short editorial caption for shoppers."}
                  </p>
                  <span className="mt-3 inline-flex rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
                    {bannerCtaLabel.trim() || "Explore"} →
                  </span>
                </div>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? t("admin.savingAction") : "Add to homepage"}
            </Button>
          </div>
        </form>

        {/* Right: Live Storefront Wireframe Preview */}
        <div className="min-w-0 space-y-6">
          {loading ? (
            <div className="space-y-4" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-32 animate-pulse rounded-2xl bg-[var(--sand)]" />
              ))}
            </div>
          ) : features.length === 0 ? (
            <div className="enku-admin-window p-10 text-center">
              <LayoutTemplate
                className="mx-auto h-8 w-8 text-[var(--muted)]"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-medium text-[var(--charcoal)]">
                {t("admin.homepageEmpty")}
              </p>
            </div>
          ) : (
            <>
              {/* 1. Hero Banners Strip */}
              <section className="enku-admin-window enku-stage enku-admin-stage">
                <div className="enku-admin-window__chrome">
                  <div className="flex items-center gap-2">
                    <Megaphone className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                      Hero &amp; Editorial Banners
                    </h2>
                  </div>
                  <Badge tone="neutral">{lookups.banners.length} pinned</Badge>
                </div>

                <div className="p-4 sm:p-5">
                  {lookups.banners.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">
                      No promotional banners pinned. Default storefront hero displays.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {lookups.banners.map((f) => {
                        const busy = busyId === f.id;
                        const title = String(f.payload?.title ?? "Untitled Banner");
                        const subtitle = f.payload?.subtitle ? String(f.payload.subtitle) : null;
                        const ctaLabel = f.payload?.ctaLabel ? String(f.payload.ctaLabel) : "Explore";
                        const ctaHref = f.payload?.ctaHref ? String(f.payload.ctaHref) : "/shop";

                        return (
                          <div
                            key={f.id}
                            className={cn(
                              "flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center",
                              f.isActive
                                ? "bg-[var(--forest-deep)] text-white"
                                : "border border-[var(--sand-dark)] bg-[var(--offwhite)] text-[var(--charcoal)] opacity-75"
                            )}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={cn(
                                    "rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                                    f.isActive
                                      ? "bg-white/15 text-[var(--gold)]"
                                      : "bg-[var(--sand)] text-[var(--muted)]"
                                  )}
                                >
                                  {f.isActive ? "Live on Storefront" : "Hidden"}
                                </span>
                                <span className="font-mono text-[11px] opacity-75">{ctaHref}</span>
                              </div>
                              <p className="font-display text-lg font-semibold">{title}</p>
                              {subtitle && <p className="text-xs opacity-80">{subtitle}</p>}
                              <p className="pt-1 text-xs font-semibold opacity-90">
                                Button: {ctaLabel} →
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => void toggleActive(f)}
                              >
                                {f.isActive ? (
                                  <>
                                    <EyeOff className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                                    {t("admin.deactivateAction")}
                                  </>
                                ) : (
                                  <>
                                    <Eye className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                                    {t("admin.enableAction")}
                                  </>
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                disabled={busy}
                                onClick={() => void removeFeature(f.id)}
                                aria-label={`Remove ${title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* 2. Featured Handmade Pieces Grid */}
              <section className="enku-admin-window enku-stage enku-admin-stage">
                <div className="enku-admin-window__chrome">
                  <div className="flex items-center gap-2">
                    <ShoppingBag className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                      Featured Handmade Pieces
                    </h2>
                  </div>
                  <Badge tone="neutral">{lookups.productPins.length} pinned</Badge>
                </div>

                <div className="p-4 sm:p-5">
                  {lookups.productPins.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">
                      No manually pinned products. Newest verified arrivals fill this shelf automatically.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {lookups.productPins.map((f) => {
                        const busy = busyId === f.id;
                        const prod = f.refId ? lookups.productById.get(f.refId) : undefined;
                        return (
                          <div
                            key={f.id}
                            className={cn(
                              "flex flex-col justify-between gap-3 rounded-2xl border p-3.5",
                              f.isActive
                                ? "border-[var(--sand-dark)] bg-white"
                                : "border-[var(--sand-dark)] bg-[var(--offwhite)] opacity-70"
                            )}
                          >
                            <div className="flex items-center gap-3">
                              {prod?.primaryImageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={prod.primaryImageUrl}
                                  alt={prod.title}
                                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                                />
                              ) : (
                                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--sand)] text-[var(--muted)]">
                                  <ImageIcon className="h-5 w-5" aria-hidden="true" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[var(--charcoal)]">
                                  {prod ? prod.title : `Product ${f.refId ?? ""}`}
                                </p>
                                <p className="truncate text-xs text-[var(--muted)]">
                                  {prod
                                    ? `${prod.sellerShopName} · ${etb(prod.listingPriceMinor ?? prod.priceMinor)}`
                                    : `Ref: ${f.refId ?? ""}`}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 border-t border-[var(--sand-dark)]/60 pt-2.5">
                              <Badge tone={f.isActive ? "success" : "neutral"}>
                                {f.isActive ? "Visible" : "Hidden"}
                              </Badge>
                              <div className="flex items-center gap-1.5">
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
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* 3. Artisan Spotlights */}
              <section className="enku-admin-window enku-stage enku-admin-stage">
                <div className="enku-admin-window__chrome">
                  <div className="flex items-center gap-2">
                    <Store className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                      Artisan Studio Spotlights
                    </h2>
                  </div>
                  <Badge tone="neutral">{lookups.artisanPins.length} pinned</Badge>
                </div>

                <div className="p-4 sm:p-5">
                  {lookups.artisanPins.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">
                      No studio spotlights pinned yet.
                    </p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {lookups.artisanPins.map((f) => {
                        const busy = busyId === f.id;
                        const artisan = f.refId ? lookups.artisanById.get(f.refId) : undefined;
                        return (
                          <div
                            key={f.id}
                            className={cn(
                              "flex flex-col justify-between gap-3 rounded-2xl border p-3.5",
                              f.isActive
                                ? "border-[var(--sand-dark)] bg-white"
                                : "border-[var(--sand-dark)] bg-[var(--offwhite)] opacity-70"
                            )}
                          >
                            <div className="flex items-center gap-3">
                              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--forest)] font-display text-sm font-bold text-white">
                                {(artisan?.shopName ?? "EN").slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[var(--charcoal)]">
                                  {artisan ? artisan.shopName : `Artisan ${f.refId ?? ""}`}
                                </p>
                                <p className="flex items-center gap-1 truncate text-xs text-[var(--muted)]">
                                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  {artisan ? `${artisan.city} · ${artisan.completedSalesCount} sales` : `Ref: ${f.refId ?? ""}`}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 border-t border-[var(--sand-dark)]/60 pt-2.5">
                              <Badge tone={f.isActive ? "success" : "neutral"}>
                                {f.isActive ? "Spotlighted" : "Hidden"}
                              </Badge>
                              <div className="flex items-center gap-1.5">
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
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {lookups.otherPins.length > 0 && (
                <section className="enku-admin-window p-4 sm:p-5 space-y-2">
                  <h2 className="text-sm font-bold text-[var(--charcoal)]">Additional Curated Slots</h2>
                  {lookups.otherPins.map((f) => {
                    const busy = busyId === f.id;
                    return (
                      <div
                        key={f.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--sand-dark)] p-3 text-sm"
                      >
                        <span>
                          <Badge tone="neutral">{f.type}</Badge> Ref: {f.refId ?? ""}
                        </span>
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
                      </div>
                    );
                  })}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
