"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Compass,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Badge, Count } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { CategoryItem } from "@/lib/auth-types";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const createCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name must be at least 2 characters.").max(120),
  parentId: z.string().optional(),
});

type CreateCategoryFormValues = z.infer<typeof createCategorySchema>;

const DEPARTMENT_ACCENTS = [
  "bg-[var(--forest-deep)] text-white",
  "bg-[var(--clay)] text-white",
  "bg-[var(--forest)] text-white",
  "bg-[var(--charcoal)] text-white",
] as const;

export function CategoriesManager() {
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showCreateBar, setShowCreateBar] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<CreateCategoryFormValues>({
    resolver: zodResolver(createCategorySchema),
    defaultValues: { name: "", parentId: "" },
  });

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await apiFetch<CategoryItem[]>("/api/v1/admin/categories");
      setCategories(items);
      setDraftNames(Object.fromEntries(items.map((item) => [item.id, item.name])));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load categories.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  async function onCreate(values: CreateCategoryFormValues) {
    setError(null);
    try {
      const created = await apiFetch<CategoryItem>("/api/v1/admin/categories", {
        method: "POST",
        body: JSON.stringify({
          name: values.name,
          parentId: values.parentId ? values.parentId : null,
          isActive: true,
        }),
      });
      setCategories((prev) => [...prev, created]);
      setDraftNames((prev) => ({ ...prev, [created.id]: created.name }));
      reset({ name: "", parentId: "" });
      setShowCreateBar(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create category.");
    }
  }

  async function saveRename(category: CategoryItem) {
    const nextName = (draftNames[category.id] ?? "").trim();
    if (nextName.length < 2 || nextName === category.name) {
      setEditingId(null);
      return;
    }
    setBusyId(category.id);
    setError(null);
    try {
      const updated = await apiFetch<CategoryItem>(`/api/v1/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: nextName }),
      });
      setCategories((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setEditingId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to rename category.");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleActive(category: CategoryItem) {
    setBusyId(category.id);
    setError(null);
    try {
      const updated = await apiFetch<CategoryItem>(`/api/v1/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !category.isActive }),
      });
      setCategories((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update category.");
    } finally {
      setBusyId(null);
    }
  }

  async function moveCategory(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(targetIndex, 0, moved);

    setBusyId(moved.id);
    setError(null);
    try {
      const updated = await apiFetch<CategoryItem[]>("/api/v1/admin/categories/reorder", {
        method: "POST",
        body: JSON.stringify({ orderedIds: reordered.map((c) => c.id) }),
      });
      setCategories(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reorder categories.");
    } finally {
      setBusyId(null);
    }
  }

  function startAddChild(parentId: string) {
    setShowCreateBar(true);
    setValue("parentId", parentId);
    setTimeout(() => setFocus("name"), 40);
  }

  const taxonomy = useMemo(() => {
    const indexById = new Map(categories.map((c, idx) => [c.id, idx]));
    const byId = new Map(categories.map((c) => [c.id, c]));
    const roots = categories.filter((c) => !c.parentId || !byId.has(c.parentId));
    const childrenByParent = new Map<string, CategoryItem[]>();
    for (const c of categories) {
      if (c.parentId && byId.has(c.parentId)) {
        const list = childrenByParent.get(c.parentId) ?? [];
        list.push(c);
        childrenByParent.set(c.parentId, list);
      }
    }
    const activeCount = categories.filter((c) => c.isActive).length;
    const inactiveCount = categories.length - activeCount;
    const subCount = categories.length - roots.length;

    const visibleRoots = roots.filter((root) => {
      if (statusFilter === "ACTIVE") return root.isActive;
      if (statusFilter === "INACTIVE") return !root.isActive;
      return true;
    });

    return {
      indexById,
      roots,
      visibleRoots,
      childrenByParent,
      activeCount,
      inactiveCount,
      subCount,
    };
  }, [categories, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header + Quick Action Trigger */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
            {t("admin.categoriesTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.categoriesSubtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">
            <Layers className="mr-1 h-3 w-3" aria-hidden="true" />
            <Count value={taxonomy.roots.length} duration={250} /> departments
          </Badge>
          <Badge tone="success">{taxonomy.activeCount} live</Badge>
          <Button
            type="button"
            variant={showCreateBar ? "secondary" : "primary"}
            size="sm"
            onClick={() => setShowCreateBar((prev) => !prev)}
          >
            {showCreateBar ? (
              <>
                <X className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Close creator
              </>
            ) : (
              <>
                <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                New category
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Live Storefront Department Ribbon (StageShow-style visual preview) */}
      <section
        aria-label="Live storefront department bar"
        className="enku-admin-window enku-stage enku-admin-stage"
      >
        <div className="enku-admin-window__chrome">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[var(--charcoal)]">
              Craft Department Showcase · Live Buyer Navigation Order
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["ALL", "ACTIVE", "INACTIVE"] as const).map((tab) => {
              const active = statusFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={cn(
                    "min-h-8 rounded-full px-3 text-[11px] font-semibold transition-colors",
                    active
                      ? "bg-[var(--forest)] text-white"
                      : "bg-white text-[var(--charcoal)] ring-1 ring-[var(--sand-dark)] hover:bg-[var(--sand)]"
                  )}
                >
                  {tab === "ALL"
                    ? `All (${categories.length})`
                    : tab === "ACTIVE"
                      ? `Live (${taxonomy.activeCount})`
                      : `Hidden (${taxonomy.inactiveCount})`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto bg-[var(--offwhite)]/60 px-4 py-3">
          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--clay)]" aria-hidden="true" />
            Shop pills:
          </span>
          {taxonomy.roots.filter((r) => r.isActive).length === 0 ? (
            <span className="text-xs text-[var(--muted)]">No active root departments yet.</span>
          ) : (
            taxonomy.roots
              .filter((r) => r.isActive)
              .map((root, pos) => (
                <span
                  key={root.id}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--sand-dark)] bg-white px-3 py-1 text-xs font-semibold text-[var(--charcoal)] shadow-2xs"
                >
                  <span className="font-mono text-[10px] text-[var(--muted)]">
                    {pos + 1}.
                  </span>
                  {root.name}
                </span>
              ))
          )}
        </div>
      </section>

      {/* Collapsible Horizontal Quick-Create Ribbon */}
      {showCreateBar && (
        <form
          onSubmit={handleSubmit(onCreate)}
          noValidate
          className="enku-admin-window enku-stage enku-admin-stage border-[var(--forest)]/35"
        >
          <div className="enku-admin-window__chrome">
            <div className="flex items-center gap-2">
              <FolderPlus className="h-4 w-4 text-[var(--forest)]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[var(--forest)]">
                Create Craft Department or Sub-Category
              </h2>
            </div>
          </div>

          <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-end">
            <div>
              <label
                htmlFor="new-category-name"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                {t("admin.categoryNewNameLabel")}
              </label>
              <input
                id="new-category-name"
                type="text"
                aria-invalid={Boolean(errors.name)}
                placeholder="e.g. Carved Hornware"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                {...register("name")}
              />
              {errors.name && (
                <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                  {errors.name.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="new-category-parent"
                className="block text-xs font-semibold uppercase tracking-wide text-[var(--muted)]"
              >
                {t("admin.categoryParentLabel")}
              </label>
              <select
                id="new-category-parent"
                className="mt-1.5 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                {...register("parentId")}
              >
                <option value="">{t("admin.categoryNoParent")}</option>
                {taxonomy.roots.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t("admin.categoryAdding") : t("admin.categoryAddButton")}
            </Button>
          </div>
        </form>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-4 text-sm text-[var(--danger)]"
        >
          <span>
            {t("common.errorPrefix")} {error}
          </span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadCategories()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* Main Canvas: Multi-Column Visual Craft Department Tiles */}
      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 animate-pulse rounded-2xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : taxonomy.visibleRoots.length === 0 ? (
        <div className="surface-atelier rounded-2xl border border-[var(--sand-dark)] p-10 text-center text-sm text-[var(--muted)]">
          {categories.length === 0 ? t("admin.categoriesEmpty") : "No craft departments match this filter."}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {taxonomy.visibleRoots.map((root, tileIdx) => {
            const globalIdx = taxonomy.indexById.get(root.id) ?? 0;
            const children = taxonomy.childrenByParent.get(root.id) ?? [];
            const isEditingRoot = editingId === root.id;
            const isBusy = busyId === root.id;
            const rootDraft = draftNames[root.id] ?? root.name;
            const accentClass = DEPARTMENT_ACCENTS[tileIdx % DEPARTMENT_ACCENTS.length];

            return (
              <article
                key={root.id}
                className={cn(
                  "flex flex-col justify-between overflow-hidden rounded-2xl border bg-white shadow-xs transition-shadow hover:shadow-sm",
                  root.isActive ? "border-[var(--sand-dark)]" : "border-[var(--sand-dark)] opacity-75"
                )}
              >
                {/* Distinct Editorial Header Band per Department */}
                <div>
                  <div className={cn("px-5 py-4", accentClass)}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[11px] font-bold">
                        Slot #{globalIdx + 1}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`${t("admin.moveUp")}: ${root.name}`}
                          disabled={globalIdx === 0 || isBusy}
                          onClick={() => void moveCategory(globalIdx, -1)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white transition-colors hover:bg-white/25 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t("admin.moveDown")}: ${root.name}`}
                          disabled={globalIdx === categories.length - 1 || isBusy}
                          onClick={() => void moveCategory(globalIdx, 1)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/12 text-white transition-colors hover:bg-white/25 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {isEditingRoot ? (
                      <div className="mt-3 flex items-center gap-2">
                        <label htmlFor={`cat-name-${root.id}`} className="sr-only">
                          {root.name}
                        </label>
                        <input
                          id={`cat-name-${root.id}`}
                          type="text"
                          value={rootDraft}
                          onChange={(e) =>
                            setDraftNames((prev) => ({ ...prev, [root.id]: e.target.value }))
                          }
                          className="h-10 min-w-0 flex-1 rounded-lg bg-white px-3 text-sm font-semibold text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-white"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void saveRename(root)}
                          aria-label={`Save ${root.name}`}
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-[var(--forest)] hover:bg-[var(--sand)]"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftNames((prev) => ({ ...prev, [root.id]: root.name }));
                            setEditingId(null);
                          }}
                          aria-label="Cancel rename"
                          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <div className="mt-3 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h2 className="truncate font-display text-xl font-semibold">
                            {root.name}
                          </h2>
                          <p className="mt-0.5 font-mono text-xs text-white/75">/{root.slug}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingId(root.id)}
                          aria-label={`Rename ${root.name}`}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/12 text-white hover:bg-white/25"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Sub-Categories Nested Showcase Tray */}
                  <div className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                      <span>Sub-categories ({children.length})</span>
                      <button
                        type="button"
                        onClick={() => startAddChild(root.id)}
                        className="inline-flex items-center gap-1 font-semibold text-[var(--forest)] hover:underline"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        Add sub
                      </button>
                    </div>

                    {children.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[var(--sand-dark)] bg-[var(--offwhite)]/60 px-3.5 py-4 text-center text-xs text-[var(--muted)]">
                        Standalone department · No child branches
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {children.map((child) => {
                          const childIdx = taxonomy.indexById.get(child.id) ?? 0;
                          const childEditing = editingId === child.id;
                          const childBusy = busyId === child.id;
                          const childDraft = draftNames[child.id] ?? child.name;

                          return (
                            <li
                              key={child.id}
                              className="rounded-xl border border-[var(--sand-dark)]/80 bg-[var(--offwhite)]/60 p-2.5"
                            >
                              {childEditing ? (
                                <div className="flex items-center gap-1.5">
                                  <label htmlFor={`cat-name-${child.id}`} className="sr-only">
                                    {child.name}
                                  </label>
                                  <input
                                    id={`cat-name-${child.id}`}
                                    type="text"
                                    value={childDraft}
                                    onChange={(e) =>
                                      setDraftNames((prev) => ({
                                        ...prev,
                                        [child.id]: e.target.value,
                                      }))
                                    }
                                    className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--sand-dark)] bg-white px-2.5 text-xs font-semibold text-[var(--charcoal)]"
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={childBusy}
                                    onClick={() => void saveRename(child)}
                                  >
                                    {t("admin.saveAction")}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setDraftNames((prev) => ({
                                        ...prev,
                                        [child.id]: child.name,
                                      }));
                                      setEditingId(null);
                                    }}
                                  >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                  </Button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-[var(--charcoal)]">
                                      {child.name}
                                    </p>
                                    <p className="truncate font-mono text-[10px] text-[var(--muted)]">
                                      /{child.slug}
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(child.id)}
                                      aria-label={`Rename ${child.name}`}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-white hover:text-[var(--forest)]"
                                    >
                                      <Pencil className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={childIdx === 0 || childBusy}
                                      onClick={() => void moveCategory(childIdx, -1)}
                                      aria-label={`${t("admin.moveUp")}: ${child.name}`}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-white disabled:opacity-35"
                                    >
                                      <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={childBusy}
                                      onClick={() => void toggleActive(child)}
                                      className={cn(
                                        "rounded-full px-2 py-0.5 text-[10px] font-bold transition-colors",
                                        child.isActive
                                          ? "bg-[var(--green)]/15 text-[var(--green-strong)] hover:bg-[var(--green)]/25"
                                          : "bg-[var(--sand)] text-[var(--muted)] hover:bg-[var(--sand-dark)]"
                                      )}
                                    >
                                      {child.isActive ? "Live" : "Off"}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Department Visibility Footer */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--sand-dark)]/70 bg-[var(--offwhite)]/50 px-5 py-3">
                  <Badge tone={root.isActive ? "success" : "neutral"}>
                    {root.isActive ? t("admin.activeBadge") : t("admin.inactiveBadge")}
                  </Badge>

                  <Button
                    type="button"
                    size="sm"
                    variant={root.isActive ? "ghost" : "primary"}
                    disabled={isBusy}
                    onClick={() => void toggleActive(root)}
                  >
                    {root.isActive ? t("admin.deactivateAction") : t("admin.enableAction")}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
