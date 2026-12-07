"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, FileEdit, FileText } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { ContentPageDto, ContentStatus } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function MarkdownPreview({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[var(--charcoal)]">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) {
          return <div key={idx} className="h-1.5" />;
        }
        if (line.startsWith("### ")) {
          return (
            <h4 key={idx} className="pt-1 font-display text-sm font-bold text-[var(--forest)]">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3 key={idx} className="pt-2 font-display text-base font-bold text-[var(--forest)]">
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h2 key={idx} className="pt-1 font-display text-lg font-bold text-[var(--forest)]">
              {line.slice(2)}
            </h2>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--clay)]"
                aria-hidden="true"
              />
              <span>{line.slice(2)}</span>
            </div>
          );
        }
        return <p key={idx}>{line}</p>;
      })}
    </div>
  );
}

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
  const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");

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

  const pageStats = useMemo(() => {
    const published = pages.filter((p) => !p.isDraft).length;
    const draft = pages.length - published;
    const selected = pages.find((p) => p.slug === selectedSlug) ?? null;
    const wordCount = bodyMarkdown.trim() ? bodyMarkdown.trim().split(/\s+/).length : 0;
    return { published, draft, selected, wordCount };
  }, [pages, selectedSlug, bodyMarkdown]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.contentTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.contentSubtitle")}</p>
        </div>

        {!loading && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">{pageStats.published} published</Badge>
            {pageStats.draft > 0 && (
              <Badge tone="warning">{pageStats.draft} draft to confirm</Badge>
            )}
          </div>
        )}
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
        <div className="h-64 animate-pulse rounded-2xl bg-[var(--sand)]" aria-busy="true" />
      ) : (
        <div className="space-y-5">
          {/* Document Switcher Pill Strip */}
          <div
            className="flex flex-wrap gap-2 rounded-2xl border border-[var(--sand-dark)] bg-white p-3"
            role="tablist"
            aria-label="Policy and content documents"
          >
            {pages.map((p) => {
              const active = p.slug === selectedSlug;
              return (
                <button
                  key={p.slug}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectPage(p)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors",
                    active
                      ? "border-[var(--forest)] bg-[var(--forest)] text-white shadow-xs"
                      : "border-[var(--sand-dark)] bg-[var(--offwhite)] text-[var(--charcoal)] hover:bg-[var(--sand)]"
                  )}
                >
                  {p.isDraft ? (
                    <AlertTriangle
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        active ? "text-[var(--gold)]" : "text-[var(--clay-strong)]"
                      )}
                      aria-label="Draft"
                    />
                  ) : (
                    <CheckCircle2
                      className={cn(
                        "h-3.5 w-3.5 shrink-0",
                        active ? "text-white" : "text-[var(--green-strong)]"
                      )}
                      aria-label="Published"
                    />
                  )}
                  <span>{p.title}</span>
                  <span className="font-mono text-[11px] opacity-70">/{p.slug}</span>
                </button>
              );
            })}
          </div>

          {/* Editorial Split Studio: Write + Live Reader Preview */}
          <form
            onSubmit={(e) => void handleSave(e)}
            className="enku-admin-window enku-stage enku-admin-stage"
          >
            <div className="enku-admin-window__chrome">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
                <span className="font-display text-base font-semibold text-[var(--forest)]">
                  Editing /{selectedSlug}
                </span>
                {pageStats.selected && (
                  <span className="hidden text-xs text-[var(--muted)] sm:inline">
                    · Updated {formatEatDateTime(new Date(pageStats.selected.updatedAt))} EAT
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Mobile Pane Switcher */}
                <div className="inline-flex rounded-lg border border-[var(--sand-dark)] bg-white p-0.5 xl:hidden">
                  <button
                    type="button"
                    onClick={() => setMobilePane("edit")}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold",
                      mobilePane === "edit"
                        ? "bg-[var(--forest)] text-white"
                        : "text-[var(--charcoal)]"
                    )}
                  >
                    <FileEdit className="h-3 w-3" aria-hidden="true" />
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobilePane("preview")}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 text-xs font-semibold",
                      mobilePane === "preview"
                        ? "bg-[var(--forest)] text-white"
                        : "text-[var(--charcoal)]"
                    )}
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    Preview
                  </button>
                </div>

                <Badge tone={status === "PUBLISHED" ? "success" : "warning"}>{status}</Badge>
              </div>
            </div>

            <div className="grid divide-y divide-[var(--sand-dark)] xl:grid-cols-2 xl:divide-x xl:divide-y-0">
              {/* Left Editor Pane */}
              <div className={cn("space-y-4 p-5 sm:p-6", mobilePane === "preview" && "hidden xl:block")}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="content-title"
                      className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
                    >
                      Page Title
                    </label>
                    <input
                      id="content-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="content-status"
                      className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
                    >
                      Publication Status
                    </label>
                    <select
                      id="content-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ContentStatus)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                    >
                      <option value="DRAFT">DRAFT (owner-to-confirm banner)</option>
                      <option value="PUBLISHED">PUBLISHED</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="content-body"
                      className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
                    >
                      Markdown / Policy Text
                    </label>
                    <span className="text-[11px] font-medium text-[var(--muted)] tabular-nums">
                      {pageStats.wordCount} words
                    </span>
                  </div>
                  <textarea
                    id="content-body"
                    rows={14}
                    required
                    value={bodyMarkdown}
                    onChange={(e) => setBodyMarkdown(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)]/35 p-3.5 font-mono text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--sand-dark)]/60 pt-4">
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
                  <span className="text-xs text-[var(--muted)]">Route: /policies/{selectedSlug}</span>
                </div>
              </div>

              {/* Right Live Buyer Reader Preview */}
              <div
                className={cn(
                  "bg-[var(--offwhite)]/55 p-5 sm:p-6",
                  mobilePane === "edit" && "hidden xl:block"
                )}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Live Buyer Page Preview
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted)]">
                    enkumade.et/{selectedSlug}
                  </span>
                </div>

                <div className="rounded-2xl border border-[var(--sand-dark)] bg-white p-5 shadow-2xs space-y-4">
                  {status === "DRAFT" && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-[var(--gold)] bg-[var(--gold)]/20 p-3 text-xs font-medium text-[var(--charcoal)]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t("policy.draftBanner")}</span>
                    </div>
                  )}

                  <h3 className="font-display text-xl font-semibold text-[var(--forest)]">
                    {title || "Untitled Policy Page"}
                  </h3>

                  <div className="border-t border-[var(--sand-dark)]/60 pt-3">
                    {bodyMarkdown.trim() ? (
                      <MarkdownPreview markdown={bodyMarkdown} />
                    ) : (
                      <p className="text-sm italic text-[var(--muted)]">
                        Start writing markdown on the left to preview how shoppers will read this page.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
