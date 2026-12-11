"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, SlidersHorizontal } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import type { SettingItem } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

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

function formatGroupTitle(group: string): string {
  if (!group) return "General";
  return group
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function SettingsManager() {
  const [settings, setSettings] = useState<SettingItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [activeGroup, setActiveGroup] = useState<string>("ALL");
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
      showActionToast({
        dedupeKey: `setting-${updated.key}`,
        title: "Setting saved",
        message: updated.label,
      });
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
      showActionToast({
        dedupeKey: `setting-${confirmed.key}`,
        title: "Setting confirmed!",
        message: confirmed.label,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to confirm setting.");
    } finally {
      setSavingKey(null);
    }
  }

  const commissionUnset = settings
    .filter((s) => s.key === "fees.commissionBps" || s.key === "fees.commissionFixedMinor")
    .every((s) => s.value === null);

  const summary = useMemo(() => {
    const groups = Array.from(new Set(settings.map((s) => s.group || "general")));
    const unconfirmed = settings.filter((s) => s.requiresConfirmation && !s.isConfirmed).length;
    const confirmed = settings.filter((s) => s.requiresConfirmation && s.isConfirmed).length;
    return { groups, unconfirmed, confirmed };
  }, [settings]);

  const visibleSettings = useMemo(() => {
    if (activeGroup === "ALL") return settings;
    return settings.filter((s) => (s.group || "general") === activeGroup);
  }, [settings, activeGroup]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.settingsTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.settingsSubtitle")}</p>
        </div>

        {!loading && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral">
              <SlidersHorizontal className="mr-1 h-3 w-3" aria-hidden="true" />
              {settings.length} rules
            </Badge>
            <Badge tone={summary.unconfirmed > 0 ? "warning" : "success"}>
              {summary.unconfirmed > 0
                ? `${summary.unconfirmed} awaiting owner confirm`
                : `${summary.confirmed} confirmed`}
            </Badge>
          </div>
        )}
      </div>

      {!loading && commissionUnset && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-[var(--gold)] bg-[var(--gold)]/20 p-4"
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

      {/* Group Tabs */}
      {!loading && summary.groups.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Rule groups">
          <button
            type="button"
            onClick={() => setActiveGroup("ALL")}
            className={cn(
              "min-h-10 rounded-full px-4 text-xs font-semibold transition-colors",
              activeGroup === "ALL"
                ? "bg-[var(--forest)] text-white shadow-xs"
                : "bg-white text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)] hover:bg-[var(--sand)]"
            )}
          >
            All rules ({settings.length})
          </button>
          {summary.groups.map((grp) => {
            const count = settings.filter((s) => (s.group || "general") === grp).length;
            const active = activeGroup === grp;
            return (
              <button
                key={grp}
                type="button"
                onClick={() => setActiveGroup(grp)}
                className={cn(
                  "min-h-10 rounded-full px-4 text-xs font-semibold transition-colors",
                  active
                    ? "bg-[var(--forest)] text-white shadow-xs"
                    : "bg-white text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)] hover:bg-[var(--sand)]"
                )}
              >
                {formatGroupTitle(grp)} ({count})
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-44 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visibleSettings.map((item) => {
            const draft = drafts[item.key] ?? "";
            const isSaving = savingKey === item.key;
            const unconfirmed = item.requiresConfirmation && !item.isConfirmed;

            return (
              <article
                key={item.key}
                className={cn(
                  "flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-2xs",
                  unconfirmed
                    ? "border-[var(--gold)] border-l-4"
                    : "border-[var(--sand-dark)]"
                )}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[var(--offwhite)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)] ring-1 ring-[var(--sand-dark)]">
                          {formatGroupTitle(item.group)}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--muted)]">{item.valueType}</span>
                      </div>
                      <h2 className="mt-1.5 font-semibold text-[var(--charcoal)]">{item.label}</h2>
                      <p className="font-mono text-xs text-[var(--muted)]">{item.key}</p>
                    </div>

                    {unconfirmed ? (
                      <Badge tone="warning">
                        <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                        {t("admin.confirmBadge")}
                      </Badge>
                    ) : item.requiresConfirmation ? (
                      <Badge tone="success">
                        <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                        {t("admin.confirmedBadge")}
                      </Badge>
                    ) : null}
                  </div>

                  <p className="mt-2.5 text-sm leading-relaxed text-[var(--charcoal)]/80">
                    {item.description}
                  </p>
                </div>

                <div className="mt-4 space-y-3 border-t border-[var(--sand-dark)]/60 pt-4">
                  <div>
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
                        className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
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
                        className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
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
                        className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 font-mono text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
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
                    {unconfirmed && (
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
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
