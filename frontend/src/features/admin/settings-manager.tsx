"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { SettingItem } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

function serializeDraft(item: SettingItem): string {
  if (item.value === null || item.value === undefined) return "";
  if (Array.isArray(item.value)) return item.value.join(", ");
  return String(item.value);
}

function parseDraftValue(item: SettingItem, raw: string): unknown {
  const trimmed = raw.trim();
  if (item.valueType === "int_or_null") {
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) {
      throw new Error("Enter a whole integer or leave blank.");
    }
    return parsed;
  }
  if (item.valueType === "int") {
    const parsed = Number(trimmed);
    if (trimmed === "" || !Number.isInteger(parsed)) {
      throw new Error("Enter a whole integer.");
    }
    return parsed;
  }
  if (item.valueType === "float") {
    const parsed = Number(trimmed);
    if (trimmed === "" || Number.isNaN(parsed)) {
      throw new Error("Enter a valid number.");
    }
    return parsed;
  }
  if (item.valueType === "bool") {
    return trimmed === "true";
  }
  if (item.valueType === "enum") {
    return trimmed;
  }
  if (item.valueType === "int_list") {
    const parts = trimmed
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) {
      throw new Error("Enter comma-separated integer santim values.");
    }
    return parts.map((part) => {
      const n = Number(part);
      if (!Number.isInteger(n) || n <= 0) {
        throw new Error("All band thresholds must be positive integer santim values.");
      }
      return n;
    });
  }
  return trimmed;
}

export function SettingsManager() {
  const [settings, setSettings] = useState<SettingItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<SettingItem[]>("/api/v1/admin/settings");
      setSettings(data);
      setDrafts(Object.fromEntries(data.map((item) => [item.key, serializeDraft(item)])));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  async function saveSetting(item: SettingItem) {
    setError(null);
    setSavedKey(null);
    let parsedValue: unknown;
    try {
      parsedValue = parseDraftValue(item, drafts[item.key] ?? "");
    } catch (validationErr) {
      setError(validationErr instanceof Error ? validationErr.message : "Invalid value.");
      return;
    }

    setSavingKey(item.key);
    try {
      const updated = await apiFetch<SettingItem>(
        `/api/v1/admin/settings/${encodeURIComponent(item.key)}`,
        {
          method: "PUT",
          body: JSON.stringify({ value: parsedValue }),
        }
      );
      setSettings((prev) => prev.map((s) => (s.key === updated.key ? updated : s)));
      setDrafts((prev) => ({ ...prev, [updated.key]: serializeDraft(updated) }));
      setSavedKey(updated.key);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update setting.");
    } finally {
      setSavingKey(null);
    }
  }

  async function confirmDefaultSetting(item: SettingItem) {
    setError(null);
    setSavedKey(null);
    setSavingKey(item.key);
    try {
      const confirmed = await apiFetch<SettingItem>(
        `/api/v1/admin/settings/${encodeURIComponent(item.key)}/confirm`,
        { method: "POST" }
      );
      setSettings((prev) => prev.map((s) => (s.key === confirmed.key ? confirmed : s)));
      setSavedKey(confirmed.key);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to confirm setting.");
    } finally {
      setSavingKey(null);
    }
  }

  const commissionUnset = settings
    .filter((s) => s.key === "fees.commissionBps" || s.key === "fees.commissionFixedMinor")
    .every((s) => s.value === null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.settingsTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.settingsSubtitle")}</p>
      </div>

      {!loading && commissionUnset && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-[var(--gold)] bg-[var(--gold)]/20 p-4"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--charcoal)]"
            aria-hidden="true"
          />
          <div>
            <p className="font-bold text-[var(--charcoal)]">{t("admin.commissionWarningTitle")}</p>
            <p className="text-sm text-[var(--charcoal)]/85">{t("admin.commissionWarningBody")}</p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {t("common.errorPrefix")} {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-24 animate-pulse rounded-xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {settings.map((item) => {
            const draft = drafts[item.key] ?? "";
            const isSaving = savingKey === item.key;

            return (
              <div
                key={item.key}
                className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[var(--charcoal)]">{item.label}</p>
                    <p className="font-mono text-xs text-[var(--charcoal)]/65">{item.key}</p>
                  </div>

                  {item.requiresConfirmation && !item.isConfirmed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold)] px-3 py-1 text-xs font-semibold text-[var(--charcoal)]">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("admin.confirmBadge")}
                    </span>
                  ) : item.requiresConfirmation ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--green)] px-3 py-1 text-xs font-semibold text-white">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("admin.confirmedBadge")}
                    </span>
                  ) : null}
                </div>

                <p className="mt-2 text-sm text-[var(--charcoal)]/80">{item.description}</p>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex-1">
                    <label htmlFor={`setting-${item.key}`} className="sr-only">
                      {item.label}
                    </label>

                    {item.valueType === "bool" ? (
                      <select
                        id={`setting-${item.key}`}
                        value={draft}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))
                        }
                        className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)] sm:max-w-xs"
                      >
                        <option value="true">Enabled (true)</option>
                        <option value="false">Disabled (false)</option>
                      </select>
                    ) : item.valueType === "enum" ? (
                      <select
                        id={`setting-${item.key}`}
                        value={draft}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))
                        }
                        className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)] sm:max-w-xs"
                      >
                        {item.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`setting-${item.key}`}
                        type="text"
                        inputMode={item.valueType === "int_list" ? "text" : "decimal"}
                        placeholder={
                          item.valueType === "int_or_null" ? t("admin.unsetPlaceholder") : undefined
                        }
                        value={draft}
                        onChange={(e) =>
                          setDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))
                        }
                        className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)] sm:max-w-sm"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => void saveSetting(item)}
                    >
                      {isSaving ? t("admin.savingAction") : t("admin.confirmAndSave")}
                    </Button>
                    {item.requiresConfirmation && !item.isConfirmed && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isSaving}
                        onClick={() => void confirmDefaultSetting(item)}
                      >
                        {t("admin.confirmDefaultBtn")}
                      </Button>
                    )}
                    {savedKey === item.key && (
                      <span
                        role="status"
                        aria-live="polite"
                        className="text-xs font-semibold text-[var(--green-strong)]"
                      >
                        {t("admin.savedNotice")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
