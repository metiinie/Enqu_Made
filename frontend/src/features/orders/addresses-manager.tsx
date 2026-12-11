"use client";

import { useCallback, useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { AddressDto, CanonicalCityDto, DeliveryZoneDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";

const addressSchema = z.object({
  label: z.string().trim().max(64).optional(),
  fullName: z.string().trim().min(2, "Full name is required.").max(160),
  phone: z.string().trim().min(6, "Enter a valid phone number.").max(32),
  city: z.string().trim().min(2, "City is required.").max(100),
  subCity: z.string().trim().max(100).optional(),
  line1: z.string().trim().min(3, "Street or landmark is required.").max(255),
  notes: z.string().trim().max(500).optional(),
  isDefault: z.boolean().optional(),
});

type AddressFormValues = z.infer<typeof addressSchema>;

export function AddressesManager({
  onAddressCreated,
  compactFormOnly = false,
}: {
  onAddressCreated?: (a: AddressDto) => void;
  compactFormOnly?: boolean;
}) {
  const [addresses, setAddresses] = useState<AddressDto[]>([]);
  const [cities, setCities] = useState<CanonicalCityDto[]>([]);
  const [zones, setZones] = useState<DeliveryZoneDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AddressFormValues>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      label: "",
      fullName: "",
      phone: "",
      city: "Addis Ababa",
      subCity: "",
      line1: "",
      notes: "",
      isDefault: true,
    },
  });

  const watchedCity = watch("city");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [addrRows, zoneRows, cityRows] = await Promise.all([
        compactFormOnly
          ? Promise.resolve<AddressDto[]>([])
          : apiFetch<AddressDto[]>("/api/v1/account/addresses"),
        apiFetch<DeliveryZoneDto[]>("/api/v1/delivery-zones"),
        apiFetch<CanonicalCityDto[]>("/api/v1/cities").catch(() => [] as CanonicalCityDto[]),
      ]);
      setAddresses(addrRows);
      setZones(zoneRows);
      setCities(cityRows);
      const firstActive = cityRows.find((c) => c.inActiveZone);
      if (firstActive) {
        setValue("city", firstActive.nameEn, { shouldValidate: false });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load addresses.");
    } finally {
      setLoading(false);
    }
  }, [compactFormOnly, setValue]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function onSubmit(values: AddressFormValues) {
    setError(null);
    try {
      const created = await apiFetch<AddressDto>("/api/v1/account/addresses", {
        method: "POST",
        body: JSON.stringify({
          label: values.label || null,
          fullName: values.fullName,
          phone: values.phone,
          city: values.city,
          subCity: values.subCity || null,
          line1: values.line1,
          notes: values.notes || null,
          isDefault: Boolean(values.isDefault),
        }),
      });
      if (!compactFormOnly) {
        await loadData();
      }
      reset({
        label: "",
        fullName: "",
        phone: "",
        city: values.city,
        subCity: "",
        line1: "",
        notes: "",
        isDefault: false,
      });
      onAddressCreated?.(created);
      showActionToast({
        dedupeKey: "address-saved",
        title: "Delivery address saved",
        message: `${created.city} address added to your account.`,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save address.");
    }
  }

  async function makeDefault(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch<AddressDto>(`/api/v1/account/addresses/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isDefault: true }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to set default address.");
    } finally {
      setBusyId(null);
    }
  }

  async function removeAddress(id: string) {
    setBusyId(id);
    setError(null);
    try {
      await apiFetch<void>(`/api/v1/account/addresses/${id}`, { method: "DELETE" });
      setAddresses((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete address.");
    } finally {
      setBusyId(null);
    }
  }

  const activeCities = cities.filter((c) => c.inActiveZone);
  const unsupportedCities = cities.filter((c) => !c.inActiveZone);
  const serviceCities = Array.from(new Set(zones.flatMap((z) => z.cities))).sort();
  const selectedCityInfo = cities.find(
    (c) => c.nameEn.toLowerCase() === (watchedCity ?? "").trim().toLowerCase()
  );
  const isSelectedOutsideZone =
    cities.length > 0 && selectedCityInfo !== undefined && !selectedCityInfo.inActiveZone;

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {!compactFormOnly && (
        <>
          {loading ? (
            <div className="h-28 animate-pulse rounded-2xl bg-[var(--sand)]" aria-busy="true" />
          ) : addresses.length === 0 ? (
            <p className="rounded-xl border border-[var(--sand-dark)] bg-white p-6 text-sm text-[var(--charcoal)]/75">
              {t("addresses.empty")}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {addresses.map((addr) => {
                const busy = busyId === addr.id;
                return (
                  <li
                    key={addr.id}
                    className="flex flex-col justify-between rounded-xl border border-[var(--sand-dark)] bg-white p-4 space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[var(--charcoal)]">
                          {addr.label ? `${addr.label} · ` : ""}
                          {addr.fullName}
                        </p>
                        {addr.isDefault && (
                          <span className="rounded-full bg-[var(--green)] px-2.5 py-0.5 text-xs font-semibold text-white">
                            {t("addresses.defaultBadge")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--charcoal)]/80">
                        {addr.line1}, {addr.subCity ? `${addr.subCity}, ` : ""}
                        {addr.city}
                      </p>
                      <p className="text-xs text-[var(--charcoal)]/70">{addr.phone}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      {!addr.isDefault && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void makeDefault(addr.id)}
                        >
                          Make default
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => void removeAddress(addr.id)}
                      >
                        {t("seller.deleteAction")}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {/* Add address form */}
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className={
          compactFormOnly
            ? "space-y-4 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] p-4 sm:p-5"
            : "space-y-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-6"
        }
      >
        <h3 className="text-base font-bold text-[var(--charcoal)]">{t("addresses.addTitle")}</h3>

        {serviceCities.length > 0 && (
          <p className="text-xs text-[var(--muted)]">
            <strong>{t("product.serviceAreasLabel")}</strong> {serviceCities.join(", ")}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="addr-name" className="block text-sm font-medium text-[var(--charcoal)]">
              {t("addresses.fullNameField")}
            </label>
            <input
              id="addr-name"
              type="text"
              autoComplete="name"
              aria-invalid={Boolean(errors.fullName)}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("fullName")}
            />
            {errors.fullName && (
              <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                {errors.fullName.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="addr-phone"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("addresses.phoneField")}
            </label>
            <input
              id="addr-phone"
              type="tel"
              autoComplete="tel"
              placeholder="e.g. 0911223344"
              aria-invalid={Boolean(errors.phone)}
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("phone")}
            />
            {errors.phone && (
              <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                {errors.phone.message}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="addr-label"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("addresses.labelField")}
            </label>
            <input
              id="addr-label"
              type="text"
              placeholder="Home, Work..."
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("label")}
            />
          </div>

          <div>
            <label htmlFor="addr-city" className="block text-sm font-medium text-[var(--charcoal)]">
              {t("addresses.cityField")}
            </label>
            {cities.length > 0 ? (
              <select
                id="addr-city"
                aria-invalid={Boolean(errors.city)}
                className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm text-[var(--charcoal)]"
                {...register("city")}
              >
                {activeCities.length > 0 && (
                  <optgroup label={t("addresses.selectCityActiveGroup")}>
                    {activeCities.map((city) => (
                      <option key={city.slug} value={city.nameEn}>
                        {city.nameEn}
                        {city.feeMinor !== null ? ` (${etb(city.feeMinor)} / shipment)` : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
                {unsupportedCities.length > 0 && (
                  <optgroup label={t("addresses.selectCityUnsupportedGroup")}>
                    {unsupportedCities.map((city) => (
                      <option key={city.slug} value={city.nameEn}>
                        {city.nameEn} ({city.region})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            ) : (
              <select
                id="addr-city"
                aria-invalid={Boolean(errors.city)}
                className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm text-[var(--charcoal)]"
                {...register("city")}
              >
                {(serviceCities.length > 0 ? serviceCities : ["Addis Ababa"]).map((cityName) => (
                  <option key={cityName} value={cityName}>
                    {cityName}
                  </option>
                ))}
              </select>
            )}
            {errors.city && (
              <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                {errors.city.message}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="addr-subcity"
              className="block text-sm font-medium text-[var(--charcoal)]"
            >
              {t("addresses.subCityField")}
            </label>
            <input
              id="addr-subcity"
              type="text"
              placeholder="e.g. Bole, Kirkos"
              className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
              {...register("subCity")}
            />
          </div>
        </div>

        {isSelectedOutsideZone && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--gold)] bg-[var(--gold)]/20 p-3 text-xs font-medium text-[var(--charcoal)]"
          >
            {t("addresses.outsideZoneWarning")}
          </p>
        )}

        <div>
          <label htmlFor="addr-line1" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("addresses.line1Field")}
          </label>
          <input
            id="addr-line1"
            type="text"
            placeholder="Street, landmark, or house number"
            aria-invalid={Boolean(errors.line1)}
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
            {...register("line1")}
          />
          {errors.line1 && (
            <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
              {errors.line1.message}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="addr-notes" className="block text-sm font-medium text-[var(--charcoal)]">
            {t("addresses.notesField")}
          </label>
          <input
            id="addr-notes"
            type="text"
            className="mt-1 h-11 w-full rounded-md border border-[var(--charcoal)]/25 bg-white px-3 text-sm"
            {...register("notes")}
          />
        </div>

        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-[var(--charcoal)]">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[var(--clay)]"
            {...register("isDefault")}
          />
          <span>{t("addresses.defaultCheckbox")}</span>
        </label>

        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t("admin.savingAction") : t("addresses.saveBtn")}
        </Button>
      </form>
    </div>
  );
}
