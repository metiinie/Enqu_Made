"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { ContentPageDto, ContentStatus } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

export function ContentPagesManager() {
  const [pages, setPages] = useState<ContentPageDto[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [title, setTitle] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [status, setStatus] = useState<ContentStatus>("DRAFT");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiFetch<ContentPageDto[]>("/api/v1/admin/content");
      setPages(list);
      const first = list[0];
      if (first) {
        setSelectedSlug(first.slug);
        setTitle(first.title);
        setBodyMarkdown(first.bodyMarkdown);
        setStatus(first.status);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load content pages.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPages();
  }, [loadPages]);

  function selectPage(page: ContentPageDto) {
    setSelectedSlug(page.slug);
    setTitle(page.title);
    setBodyMarkdown(page.bodyMarkdown);
    setStatus(page.status);
    setSavedNotice(false);
    setError(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSlug) return;
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      const updated = await apiFetch<ContentPageDto>(
        `/api/v1/admin/content/${encodeURIComponent(selectedSlug)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            title: title.trim(),
            bodyMarkdown,
            status,
          }),
        }
      );
      setPages((prev) => prev.map((p) => (p.slug === updated.slug ? updated : p)));
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save content page.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.contentTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.contentSubtitle")}</p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl bg-[var(--sand)]" aria-busy="true" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <ul className="space-y-2">
            {pages.map((p) => {
              const active = p.slug === selectedSlug;
              return (
                <li key={p.slug}>
                  <button
                    type="button"
                    onClick={() => selectPage(p)}
                    className={`flex min-h-11 w-full items-center justify-between rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                      active
                        ? "border-[var(--forest)] bg-[var(--forest)] text-white shadow-sm"
                        : "border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
                    }`}
                  >
                    <span>
                      {p.title} <span className="font-mono text-xs opacity-75">/{p.slug}</span>
                    </span>
                    {p.isDraft ? (
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-label="Draft" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-label="Published" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          <form
            onSubmit={(e) => void handleSave(e)}
            className="space-y-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-6 lg:col-span-2"
          >
            <div>
              <label
                htmlFor="content-title"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                Page Title
              </label>
              <input
                id="content-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              />
            </div>

            <div>
              <label
                htmlFor="content-status"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                Publication Status
              </label>
              <select
                id="content-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ContentStatus)}
                className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)] sm:max-w-xs"
              >
                <option value="DRAFT">DRAFT (shows owner-to-confirm banner)</option>
                <option value="PUBLISHED">PUBLISHED</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="content-body"
                className="block text-sm font-medium text-[var(--charcoal)]"
              >
                Markdown / Policy Text
              </label>
              <textarea
                id="content-body"
                rows={12}
                required
                value={bodyMarkdown}
                onChange={(e) => setBodyMarkdown(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--sand-dark)] bg-white p-3.5 font-mono text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
              />
            </div>

            <div className="flex items-center gap-3">
              <Button type="submit" disabled={saving}>
                {saving ? t("admin.savingAction") : t("admin.saveAction")}
              </Button>
              {savedNotice && (
                <span
                  role="status"
                  aria-live="polite"
                  className="text-xs font-semibold text-[var(--green-strong)]"
                >
                  {t("admin.savedNotice")}
                </span>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
