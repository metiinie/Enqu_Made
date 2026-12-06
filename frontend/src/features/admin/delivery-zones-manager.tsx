"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, apiFetch } from "@/lib/api";
import type { DeliveryZoneDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb, formatMinorForInput, parseEtbToMinor } from "@/lib/money";

export function DeliveryZonesManager() {
  const [zones, setZones] = useState<DeliveryZoneDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newCities, setNewCities] = useState("");
  const [newFeeEtb, setNewFeeEtb] = useState("150");
  const [newActive, setNewActive] = useState(true);
  const [creating, setCreating] = useState(false);

  const [draftCities, setDraftCities] = useState<Record<string, string>>({});
  const [draftFees, setDraftFees] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const loadZones = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<DeliveryZoneDto[]>("/api/v1/admin/delivery-zones");
      setZones(data);
      const nextCities: Record<string, string> = {};
      const nextFees: Record<string, string> = {};
      for (const z of data) {
        nextCities[z.id] = z.cities.join(", ");
        nextFees[z.id] = formatMinorForInput(z.feeMinor);
      }
      setDraftCities(nextCities);
      setDraftFees(nextFees);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load delivery zones.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadZones();
  }, [loadZones]);

  function parseCityList(raw: string): string[] {
    return raw
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormNotice(null);
    setError(null);

    const cities = parseCityList(newCities);
    if (newName.trim().length < 2) {
      setError("Zone name must be at least 2 characters.");
      return;
    }
    if (cities.length === 0) {
      setError("Enter at least one Ethiopian city.");
      return;
    }

    let feeMinor: number;
    try {
      feeMinor = parseEtbToMinor(newFeeEtb);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter a valid ETB fee.");
      return;
    }

    setCreating(true);
    try {
      await apiFetch<DeliveryZoneDto>("/api/v1/admin/delivery-zones", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          cities,
          feeMinor,
          isActive: newActive,
        }),
      });
      setNewName("");
      setNewCities("");
      setNewFeeEtb("150");
      setFormNotice("Delivery zone created.");
      await loadZones();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create delivery zone.");
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveZone(zone: DeliveryZoneDto, nextActive?: boolean) {
    setFormNotice(null);
    setError(null);

    const cities = parseCityList(draftCities[zone.id] ?? "");
    if (cities.length === 0) {
      setError(`Enter at least one city for ${zone.name}.`);
      return;
    }

    let feeMinor: number;
    try {
      feeMinor = parseEtbToMinor(draftFees[zone.id] ?? "0");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter a valid ETB fee.");
      return;
    }

    setSavingId(zone.id);
    try {
      await apiFetch<DeliveryZoneDto>(`/api/v1/admin/delivery-zones/${zone.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          cities,
          feeMinor,
          isActive: nextActive !== undefined ? nextActive : zone.isActive,
        }),
      });
      setFormNotice(`${zone.name} updated.`);
      await loadZones();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update delivery zone.");
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section aria-labelledby="delivery-zones-heading" className="space-y-6">
      <div>
        <h2
          id="delivery-zones-heading"
          className="font-display text-2xl font-semibold text-[var(--forest)]"
        >
          {t("admin.deliveryZonesTitle")}
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.deliveryZonesSubtitle")}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => void loadZones()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {formNotice && (
        <p
          role="status"
          className="rounded-xl border border-[var(--green-strong)]/30 bg-[var(--green)]/10 px-4 py-3 text-sm font-medium text-[var(--green-strong)]"
        >
          {formNotice}
        </p>
      )}

      {/* Add new zone */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-4"
      >
        <h3 className="text-base font-bold text-[var(--charcoal)]">Add Service Zone</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="new-zone-name"
              className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
            >
              Zone name
            </label>
            <Input
              id="new-zone-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Northern Hub Cities"
              required
            />
          </div>
          <div>
            <label
              htmlFor="new-zone-cities"
              className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
            >
              Cities (comma-separated)
            </label>
            <Input
              id="new-zone-cities"
              value={newCities}
              onChange={(e) => setNewCities(e.target.value)}
              placeholder="Gondar, Axum, Lalibela"
              required
            />
          </div>
          <div>
            <label
              htmlFor="new-zone-fee"
              className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
            >
              Fee per seller shipment (ETB)
            </label>
            <Input
              id="new-zone-fee"
              value={newFeeEtb}
              onChange={(e) => setNewFeeEtb(e.target.value)}
              placeholder="150"
              required
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm text-[var(--charcoal)]">
            <input
              type="checkbox"
              checked={newActive}
              onChange={(e) => setNewActive(e.target.checked)}
              className="h-4 w-4 accent-[var(--forest)]"
            />
            Active for customer checkout
          </label>
          <Button type="submit" size="sm" disabled={creating}>
            {creating ? t("admin.savingAction") : "Add zone"}
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="h-36 animate-pulse rounded-2xl bg-[var(--sand)]" aria-busy="true" />
      ) : zones.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-8 text-center text-sm text-[var(--charcoal)]/75">
          No delivery zones configured yet.
        </div>
      ) : (
        <div className="space-y-3">
          {zones.map((z) => {
            const busy = savingId === z.id;
            return (
              <article
                key={z.id}
                className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-[var(--charcoal)]">{z.name}</h3>
                    <p className="text-xs text-[var(--charcoal)]/70">
                      Current fee: <strong>{etb(z.feeMinor)}</strong> per seller shipment
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-bold ${
                      z.isActive
                        ? "bg-[var(--green)]/15 text-[var(--green-strong)]"
                        : "bg-[var(--sand)] text-[var(--muted)]"
                    }`}
                  >
                    {z.isActive ? t("admin.activeBadge") : t("admin.inactiveBadge")}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`zone-cities-${z.id}`}
                      className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
                    >
                      Cities (comma-separated)
                    </label>
                    <Input
                      id={`zone-cities-${z.id}`}
                      value={draftCities[z.id] ?? ""}
                      onChange={(e) =>
                        setDraftCities((prev) => ({ ...prev, [z.id]: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`zone-fee-${z.id}`}
                      className="mb-1 block text-xs font-semibold text-[var(--charcoal)]"
                    >
                      Fee (ETB)
                    </label>
                    <Input
                      id={`zone-fee-${z.id}`}
                      value={draftFees[z.id] ?? ""}
                      onChange={(e) =>
                        setDraftFees((prev) => ({ ...prev, [z.id]: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleSaveZone(z)}
                  >
                    {busy ? t("admin.savingAction") : t("admin.saveAction")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleSaveZone(z, !z.isActive)}
                  >
                    {z.isActive ? t("admin.deactivateAction") : t("admin.enableAction")}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
