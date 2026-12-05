"use client";

import { useEffect, useState } from "react";
import { Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { CategoryItem, SellerProfileDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { uploadSignedFile } from "@/lib/uploads";

export function ShopProfileEditor() {
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<"profile" | "cover" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const [shopName, setShopName] = useState("");
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [bio, setBio] = useState("");
  const [contactPreference, setContactPreference] = useState("");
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
        setShopName(shop.shopName);
        setCity(shop.city);
        setRegion(shop.region ?? "");
        setBio(shop.bio ?? "");
        setContactPreference(shop.contactPreference ?? "");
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
      await apiFetch<SellerProfileDto>("/api/v1/seller/shop", {
        method: "PATCH",
        body: JSON.stringify({
          shopName: shopName.trim(),
          city: city.trim(),
          region: region.trim() || null,
          bio: bio.trim() || null,
          contactPreference: contactPreference.trim() || null,
          profileImageUrl,
          coverImageUrl,
          categoryIds: selectedCategories,
        }),
      });
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save shop profile.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="h-48 animate-pulse rounded-2xl bg-[var(--sand)]" aria-busy="true" />;
  }

  return (
    <form
      onSubmit={(e) => void handleSave(e)}
      className="space-y-5 rounded-2xl border border-[var(--sand-dark)] bg-white p-6 sm:p-8"
    >
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("seller.shopTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("seller.shopSubtitle")}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[var(--green)]/30 bg-[var(--green)]/10 p-4 text-sm font-medium text-[var(--green)]"
        >
          {t("seller.shopSaved")}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="shop-name" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("sellerApply.shopNameLabel")}
          </label>
          <input
            id="shop-name"
            type="text"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          />
        </div>

        <div>
          <label htmlFor="shop-city" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("sellerApply.cityLabel")}
          </label>
          <input
            id="shop-city"
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="shop-region" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("sellerApply.regionLabel")}
          </label>
          <input
            id="shop-region"
            type="text"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="shop-contact"
            className="block text-sm font-medium text-[var(--charcoal)]"
          >
            {t("sellerApply.contactPrefLabel")}
          </label>
          <input
            id="shop-contact"
            type="text"
            value={contactPreference}
            onChange={(e) => setContactPreference(e.target.value)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
          />
        </div>
      </div>

      <div>
        <label htmlFor="shop-bio" className="block text-sm font-medium text-[var(--charcoal)]">
          {t("sellerApply.bioLabel")}
        </label>
        <textarea
          id="shop-bio"
          rows={4}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          className="mt-1 w-full rounded-md border border-[var(--charcoal)]/25 bg-white p-3 text-sm"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-[var(--sand)]/60 p-4">
          <p className="text-sm font-medium text-[var(--charcoal)]">
            {t("seller.profileImageLabel")}
          </p>
          {profileImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profileImageUrl}
              alt={shopName}
              className="mt-2 h-20 w-20 rounded-full object-cover"
            />
          )}
          <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-white px-3 py-2 text-xs font-semibold text-[var(--charcoal)] border border-[var(--charcoal)]/20">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>
              {uploadingField === "profile" ? t("sellerApply.uploading") : "Upload photo"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingField !== null}
              onChange={(e) => void handleImageUpload("profile", e)}
              className="sr-only"
            />
          </label>
        </div>

        <div className="rounded-xl bg-[var(--sand)]/60 p-4">
          <p className="text-sm font-medium text-[var(--charcoal)]">
            {t("seller.coverImageLabel")}
          </p>
          {coverImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImageUrl}
              alt={`${shopName} cover`}
              className="mt-2 h-20 w-full rounded-lg object-cover"
            />
          )}
          <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-white px-3 py-2 text-xs font-semibold text-[var(--charcoal)] border border-[var(--charcoal)]/20">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{uploadingField === "cover" ? t("sellerApply.uploading") : "Upload cover"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingField !== null}
              onChange={(e) => void handleImageUpload("cover", e)}
              className="sr-only"
            />
          </label>
        </div>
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
                  onChange={() =>
                    setSelectedCategories((prev) =>
                      prev.includes(cat.id) ? prev.filter((id) => id !== cat.id) : [...prev, cat.id]
                    )
                  }
                  className="h-4 w-4 accent-[var(--clay)]"
                />
                <span>{cat.name}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <Button type="submit" disabled={saving || uploadingField !== null}>
        {saving ? t("admin.savingAction") : t("seller.saveShopBtn")}
      </Button>
    </form>
  );
}
