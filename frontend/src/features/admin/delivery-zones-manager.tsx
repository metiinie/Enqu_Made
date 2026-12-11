"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MapPin, Plus, Truck } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { DeliveryZoneDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { etb, formatMinorForInput, parseEtbToMinor } from "@/lib/money";
import { cn } from "@/lib/utils";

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
      showActionToast({
        dedupeKey: "admin-zone-save",
        title: "Delivery zone created",
        message: `${newName.trim()} is now configured.`,
      });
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
      showActionToast({
        dedupeKey: `admin-zone-${zone.id}`,
        title: "Delivery zone updated",
        message: `${zone.name} saved.`,
      });
      await loadZones();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update delivery zone.");
    } finally {
      setSavingId(null);
    }
  }

  const coverageStats = useMemo(() => {
    const activeZones = zones.filter((z) => z.isActive);
    const totalCities = new Set(activeZones.flatMap((z) => z.cities)).size;
    return { activeCount: activeZones.length, totalCities };
  }, [zones]);

  return (
    <section aria-labelledby="delivery-zones-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="delivery-zones-heading"
            className="font-display text-2xl font-semibold text-[var(--forest)]"
          >
            {t("admin.deliveryZonesTitle")}
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.deliveryZonesSubtitle")}</p>
        </div>

        {!loading && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">
              <Truck className="mr-1 h-3 w-3" aria-hidden="true" />
              {coverageStats.activeCount} active zones
            </Badge>
            <Badge tone="neutral">
              <MapPin className="mr-1 h-3 w-3" aria-hidden="true" />
              {coverageStats.totalCities} Ethiopian cities covered
            </Badge>
          </div>
        )}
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

      {/* Add Service Zone Window */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="enku-admin-window enku-stage enku-admin-stage"
      >
        <div className="enku-admin-window__chrome">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-[var(--forest)]">
              Add Regional Service Zone
            </h3>
          </div>
          <Badge tone="neutral">Checkout Fee Rule</Badge>
        </div>

        <div className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="new-zone-name"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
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
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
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
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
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
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm text-[var(--charcoal)]">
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
        </div>
      </form>

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
          {[1, 2].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : zones.length === 0 ? (
        <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-8 text-center text-sm text-[var(--charcoal)]/75">
          No delivery zones configured yet.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {zones.map((z) => {
            const busy = savingId === z.id;
            const liveCities = parseCityList(draftCities[z.id] ?? "");

            return (
              <article
                key={z.id}
                className={cn(
                  "flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs space-y-4",
                  z.isActive ? "border-[var(--sand-dark)]" : "border-[var(--sand-dark)] opacity-75"
                )}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-[var(--forest)]">
                        {z.name}
                      </h3>
                      <p className="text-xs text-[var(--muted)]">
                        Per seller shipment:{" "}
                        <strong className="font-mono text-[var(--charcoal)]">
                          {etb(z.feeMinor)}
                        </strong>
                      </p>
                    </div>
                    <Badge tone={z.isActive ? "success" : "neutral"}>
                      {z.isActive ? t("admin.activeBadge") : t("admin.inactiveBadge")}
                    </Badge>
                  </div>

                  {/* Visual City Coverage Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {liveCities.map((city) => (
                      <span
                        key={city}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--offwhite)] px-2.5 py-0.5 text-xs font-medium text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)]"
                      >
                        <MapPin className="h-3 w-3 text-[var(--clay-strong)]" aria-hidden="true" />
                        {city}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 border-t border-[var(--sand-dark)]/60 pt-4">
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
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
