"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Camera, CheckCircle2, MapPin, Sparkles, Store, Upload } from "lucide-react";

import { Badge, Meter } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { CategoryItem, SellerProfileDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { uploadSignedFile } from "@/lib/uploads";
import { cn } from "@/lib/utils";

export function ShopProfileEditor() {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<"profile" | "cover" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const [shopSlug, setShopSlug] = useState<string | null>(null);
  const [shopStatus, setShopStatus] = useState<string>("APPROVED");
  const [shopName, setShopName] = useState("");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [bio, setBio] = useState("");
  const [contactPreference, setContactPreference] = useState("");
  const [ownerFullName, setOwnerFullName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [workshopAddress, setWorkshopAddress] = useState("");
  const [yearsExperience, setYearsExperience] = useState("");
  const [profileImageUrl, setProfileImageUrl] = useState<string | null>(null);
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [shop, cats] = await Promise.all([
          apiFetch<SellerProfileDto>("/api/v1/seller/shop"),
          apiFetch<CategoryItem[]>("/api/v1/categories"),
        ]);
        if (!active) return;
        setCategories(cats);
        setShopSlug(shop.slug);
        setShopStatus(shop.status);
        setShopName(shop.shopName);
        setCity(shop.city);
        setRegion(shop.region ?? "");
        setBio(shop.bio ?? "");
        setContactPreference(shop.contactPreference ?? "");
        setOwnerFullName(shop.ownerFullName ?? "");
        setContactPhone(shop.contactPhone ?? "");
        setWorkshopAddress(shop.workshopAddress ?? "");
        setYearsExperience(
          shop.yearsExperience !== null && shop.yearsExperience !== undefined
            ? String(shop.yearsExperience)
            : ""
        );
        setProfileImageUrl(shop.profileImageUrl);
        setCoverImageUrl(shop.coverImageUrl);
        setSelectedCategories(shop.categories.map((c) => c.id));
      } catch (err) {
        if (active)
          setError(err instanceof ApiError ? err.message : "Failed to load shop profile.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function handleImageUpload(
    field: "profile" | "cover",
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadingField(field);
    setError(null);
    try {
      const uploaded = await uploadSignedFile(file, "shop_image");
      if (!uploaded.publicUrl) {
        throw new ApiError(
          500,
          "UPLOAD_FAILED",
          "Image upload completed without a public image URL."
        );
      }
      if (field === "profile") setProfileImageUrl(uploaded.publicUrl);
      else setCoverImageUrl(uploaded.publicUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Image upload failed.");
    } finally {
      setUploadingField(null);
    }
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSavedNotice(false);
    if (shopName.trim().length < 2 || city.trim().length < 2) {
      setError("Shop name and city are required.");
      return;
    }
    if (selectedCategories.length === 0) {
      setError("Select at least one craft category.");
      return;
    }
    setSaving(true);
    try {
      const expTrimmed = yearsExperience.trim();
      const parsedExp = expTrimmed ? Number.parseInt(expTrimmed, 10) : null;
      await apiFetch<SellerProfileDto>("/api/v1/seller/shop", {
        method: "PATCH",
        body: JSON.stringify({
          shopName: shopName.trim(),
          city: city.trim(),
          region: region.trim() || null,
          bio: bio.trim() || null,
          contactPreference: contactPreference.trim() || null,
          ownerFullName: ownerFullName.trim() || null,
          contactPhone: contactPhone.trim() || null,
          workshopAddress: workshopAddress.trim() || null,
          yearsExperience: parsedExp !== null && Number.isFinite(parsedExp) ? parsedExp : null,
          profileImageUrl,
          coverImageUrl,
          categoryIds: selectedCategories,
        }),
      });
      setSavedNotice(true);
      showActionToast({
        dedupeKey: "seller-shop-saved",
        title: "Shop profile updated",
        message: `${shopName.trim()} changes are now saved.`,
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save shop profile.");
    } finally {
      setSaving(false);
    }
  }

  const completeness = useMemo(() => {
    const checks = [
      { label: "Shop photo", done: Boolean(profileImageUrl) },
      { label: "Cover banner", done: Boolean(coverImageUrl) },
      { label: "Maker story", done: bio.trim().length >= 20 },
      { label: "Craft categories", done: selectedCategories.length > 0 },
      { label: "Contact preference", done: contactPreference.trim().length >= 2 },
    ];
    const doneCount = checks.filter((c) => c.done).length;
    return {
      checks,
      doneCount,
      total: checks.length,
      ratio: doneCount / checks.length,
    };
  }, [bio, contactPreference, coverImageUrl, profileImageUrl, selectedCategories.length]);

  const activeCategoryNames = useMemo(
    () => categories.filter((c) => selectedCategories.includes(c.id)).map((c) => c.name),
    [categories, selectedCategories]
  );

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-64 animate-pulse rounded-3xl border border-[var(--seller-border)] bg-[var(--seller-surface)]" />
        <div className="h-64 animate-pulse rounded-3xl border border-[var(--seller-border)] bg-[var(--seller-surface)]" />
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      {/* Live Storefront Banner Preview Window */}
      <section className="enku-seller-window enku-stage enku-seller-stage overflow-hidden">
        <div className="enku-seller-window__chrome">
          <div className="flex items-center gap-2">
            <Store className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
            <span className="text-xs font-bold text-[var(--seller-ink)]">
              Shop Profile · Storefront Preview
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">{shopStatus}</Badge>
            {shopSlug && (
              <Link
                href={`/artisans/${shopSlug}`}
                className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3 text-[11px] font-semibold text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
              >
                <span>View public shop</span>
                <ArrowUpRight className="h-3 w-3 text-[var(--seller-muted)]" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        {/* Cover Image + Overlapping Avatar */}
        <div className="relative">
          <div className="relative h-40 w-full overflow-hidden bg-gradient-to-br from-[var(--seller-bg)] via-[var(--seller-info)]/20 to-[var(--seller-accent)]/25 sm:h-48">
            {coverImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={coverImageUrl}
                alt={`${shopName} cover`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--seller-surface)]/85 px-3.5 py-1.5 text-xs font-semibold text-[var(--seller-muted-text)] backdrop-blur-xs">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--seller-ink)]" aria-hidden="true" />
                  Add a cover banner for your artisan studio
                </span>
              </div>
            )}

            <label className="absolute right-4 bottom-4 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--seller-ink)]/90 px-4 text-xs font-semibold text-white backdrop-blur-xs transition-opacity hover:opacity-95">
              <Camera className="h-3.5 w-3.5 text-[var(--seller-accent)]" aria-hidden="true" />
              <span>{uploadingField === "cover" ? t("sellerApply.uploading") : "Change cover"}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                disabled={uploadingField !== null}
                onChange={(e) => void handleImageUpload("cover", e)}
                className="sr-only"
              />
            </label>
          </div>

          <div className="px-5 pb-6 sm:px-7">
            <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-4 border-[var(--seller-surface)] bg-[var(--seller-bg)] shadow-sm sm:h-24 sm:w-24">
                  {profileImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={profileImageUrl}
                      alt={shopName || "Shop photo"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--seller-muted)]">
                      <Store className="h-7 w-7" aria-hidden="true" />
                    </div>
                  )}
                </div>

                <label className="mb-1 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-xs font-semibold text-[var(--seller-ink)] shadow-xs hover:bg-[var(--seller-bg)]">
                  <Upload className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                  <span>
                    {uploadingField === "profile" ? t("sellerApply.uploading") : "Upload photo"}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    disabled={uploadingField !== null}
                    onChange={(e) => void handleImageUpload("profile", e)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--seller-ink)] sm:text-3xl">
                  {shopName.trim() || t("seller.shopTitle")}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--seller-muted-text)]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                    {[city.trim(), region.trim()].filter(Boolean).join(", ") || "Ethiopia"}
                  </span>
                  {activeCategoryNames.map((name) => (
                    <span
                      key={name}
                      className="rounded-full bg-[var(--seller-bg)] px-2.5 py-0.5 font-semibold text-[var(--seller-ink)]"
                    >
                      {name}
                    </span>
                  ))}
                </div>
                <p className="max-w-2xl pt-1 text-sm leading-relaxed text-[var(--seller-muted-text)]">
                  {bio.trim() || t("seller.shopSubtitle")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm font-medium text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-2xl border border-[var(--seller-info)]/50 bg-[var(--seller-info)]/18 p-4 text-sm font-semibold text-[var(--seller-ink)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--seller-ink)]" aria-hidden="true" />
          <span>{t("seller.shopSaved")}</span>
        </div>
      )}

      {/* 2-Column Studio Details & Completeness */}
      <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
        {/* Left: Core Details & Maker Story */}
        <section className="enku-seller-window space-y-5 p-5 sm:p-6">
          <div>
            <h2 className="text-base font-bold text-[var(--seller-ink)]">
              Studio Details &amp; Story
            </h2>
            <p className="mt-0.5 text-xs text-[var(--seller-muted-text)]">
              {t("seller.shopSubtitle")}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="shop-name"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.shopNameLabel")}
              </label>
              <input
                id="shop-name"
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
            </div>

            <div>
              <label
                htmlFor="shop-city"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.cityLabel")}
              </label>
              <input
                id="shop-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="shop-region"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.regionLabel")}
              </label>
              <input
                id="shop-region"
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
            </div>

            <div>
              <label
                htmlFor="shop-contact"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.contactPrefLabel")}
              </label>
              <input
                id="shop-contact"
                type="text"
                value={contactPreference}
                onChange={(e) => setContactPreference(e.target.value)}
                placeholder="e.g. Phone, Telegram, or Email"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="shop-owner-name"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.ownerFullNameLabel")}
              </label>
              <input
                id="shop-owner-name"
                type="text"
                value={ownerFullName}
                onChange={(e) => setOwnerFullName(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
            </div>

            <div>
              <label
                htmlFor="shop-contact-phone"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.contactPhoneLabel")}
              </label>
              <input
                id="shop-contact-phone"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+251 9XX XXX XXX"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
            </div>

            <div>
              <label
                htmlFor="shop-years-exp"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.yearsExperienceLabel")}
              </label>
              <input
                id="shop-years-exp"
                type="number"
                min={0}
                max={100}
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="shop-workshop-address"
              className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
            >
              {t("sellerApply.workshopAddressLabel")}
            </label>
            <input
              id="shop-workshop-address"
              type="text"
              value={workshopAddress}
              onChange={(e) => setWorkshopAddress(e.target.value)}
              placeholder={t("sellerApply.workshopAddressPlaceholder")}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] px-3.5 text-sm text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="shop-bio"
                className="block text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]"
              >
                {t("sellerApply.bioLabel")}
              </label>
              <span className="text-[11px] text-[var(--seller-muted-text)] tabular-nums">
                {bio.length} / 2000
              </span>
            </div>
            <textarea
              id="shop-bio"
              rows={5}
              maxLength={2000}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share your craft tradition, workshop heritage, and materials..."
              className="mt-1.5 w-full rounded-xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-3.5 text-sm leading-relaxed text-[var(--seller-ink)] focus:border-[var(--seller-ink)]"
            />
          </div>
        </section>

        {/* Right: Craft Categories + Profile Strength + Save */}
        <div className="space-y-6">
          <section className="enku-seller-window space-y-4 p-5 sm:p-6">
            <fieldset>
              <legend className="text-xs font-bold uppercase tracking-wide text-[var(--seller-ink)]">
                {t("sellerApply.categoriesLabel")}
              </legend>
              <p className="mt-0.5 text-xs text-[var(--seller-muted-text)]">
                Choose the crafts showcased on your public shop.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {categories.map((cat) => {
                  const checked = selectedCategories.includes(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className={cn(
                        "flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors",
                        checked
                          ? "border-[var(--seller-accent)] bg-[var(--seller-accent)] text-[var(--seller-ink)]"
                          : "border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedCategories((prev) =>
                            prev.includes(cat.id)
                              ? prev.filter((id) => id !== cat.id)
                              : [...prev, cat.id]
                          )
                        }
                        className="sr-only"
                      />
                      <span>{cat.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </section>

          <section className="enku-seller-window enku-stage enku-seller-stage space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--seller-ink)]">Profile Strength</h2>
              <span className="rounded-full bg-[var(--seller-info)]/20 px-2.5 py-0.5 text-xs font-bold text-[var(--seller-ink)] tabular-nums">
                {completeness.doneCount} / {completeness.total}
              </span>
            </div>

            <Meter value={completeness.ratio} tone="accent" className="h-2 w-full" />

            <ul className="space-y-1.5 text-xs">
              {completeness.checks.map((item) => (
                <li
                  key={item.label}
                  className={cn(
                    "flex items-center gap-2",
                    item.done ? "font-semibold text-[var(--seller-ink)]" : "text-[var(--seller-muted-text)]"
                  )}
                >
                  <CheckCircle2
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      item.done ? "text-[var(--seller-info-text)]" : "text-[var(--seller-muted-text)]/70"
                    )}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>

            <div className="border-t border-[var(--seller-border)] pt-3">
              <Button
                type="submit"
                disabled={saving || uploadingField !== null}
                className="w-full bg-[var(--seller-ink)] text-white hover:opacity-90"
              >
                {saving ? t("admin.savingAction") : t("seller.saveShopBtn")}
              </Button>
            </div>
          </section>
        </div>
      </div>
    </form>
  );
}
