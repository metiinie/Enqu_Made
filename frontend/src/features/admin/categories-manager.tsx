"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import type { CategoryItem } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

const createCategorySchema = z.object({
  name: z.string().trim().min(2, "Category name must be at least 2 characters.").max(120),
  parentId: z.string().optional(),
});

type CreateCategoryFormValues = z.infer<typeof createCategorySchema>;

export function CategoriesManager() {
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create category.");
    }
  }

  async function saveRename(category: CategoryItem) {
    const nextName = (draftNames[category.id] ?? "").trim();
    if (nextName.length < 2 || nextName === category.name) return;
    setBusyId(category.id);
    setError(null);
    try {
      const updated = await apiFetch<CategoryItem>(`/api/v1/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: nextName }),
      });
      setCategories((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[var(--forest)] sm:text-3xl">
          {t("admin.categoriesTitle")}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("admin.categoriesSubtitle")}</p>
      </div>

      {/* Add category form */}
      <form
        onSubmit={handleSubmit(onCreate)}
        noValidate
        className="grid gap-4 rounded-2xl border border-[var(--sand-dark)] bg-white p-5 sm:grid-cols-3 sm:items-end"
      >
        <div>
          <label
            htmlFor="new-category-name"
            className="block text-sm font-medium text-[var(--charcoal)]"
          >
            {t("admin.categoryNewNameLabel")}
          </label>
          <input
            id="new-category-name"
            type="text"
            aria-invalid={Boolean(errors.name)}
            className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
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
            className="block text-sm font-medium text-[var(--charcoal)]"
          >
            {t("admin.categoryParentLabel")}
          </label>
          <select
            id="new-category-parent"
            className="mt-1 h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
            {...register("parentId")}
          >
            <option value="">{t("admin.categoryNoParent")}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t("admin.categoryAdding") : t("admin.categoryAddButton")}
        </Button>
      </form>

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

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-16 animate-pulse rounded-xl bg-[var(--sand)]" />
          ))}
        </div>
      ) : categories.length === 0 ? (
        <div className="rounded-xl border border-[var(--sand-dark)] bg-white p-8 text-center text-sm text-[var(--charcoal)]/75">
          {t("admin.categoriesEmpty")}
        </div>
      ) : (
        <ul className="space-y-3">
          {categories.map((cat, idx) => {
            const isBusy = busyId === cat.id;
            const currentDraft = draftNames[cat.id] ?? cat.name;
            return (
              <li
                key={cat.id}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--sand-dark)] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`${t("admin.moveUp")}: ${cat.name}`}
                      disabled={idx === 0 || isBusy}
                      onClick={() => void moveCategory(idx, -1)}
                    >
                      <ArrowUp className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`${t("admin.moveDown")}: ${cat.name}`}
                      disabled={idx === categories.length - 1 || isBusy}
                      onClick={() => void moveCategory(idx, 1)}
                    >
                      <ArrowDown className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>

                  <div className="flex-1">
                    <label htmlFor={`cat-name-${cat.id}`} className="sr-only">
                      {cat.name}
                    </label>
                    <input
                      id={`cat-name-${cat.id}`}
                      type="text"
                      value={currentDraft}
                      onChange={(e) =>
                        setDraftNames((prev) => ({ ...prev, [cat.id]: e.target.value }))
                      }
                      className="h-11 w-full rounded-xl border border-[var(--sand-dark)] bg-white px-3.5 text-sm font-medium text-[var(--charcoal)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
                    />
                    <p className="mt-1 text-xs text-[var(--charcoal)]/65">/{cat.slug}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      cat.isActive
                        ? "rounded-full bg-[var(--green)] px-2.5 py-0.5 text-xs font-semibold text-white"
                        : "rounded-full bg-[var(--sand)] px-2.5 py-0.5 text-xs font-semibold text-[var(--charcoal)]"
                    }
                  >
                    {cat.isActive ? t("admin.activeBadge") : t("admin.inactiveBadge")}
                  </span>

                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={isBusy || currentDraft.trim() === cat.name}
                    onClick={() => void saveRename(cat)}
                  >
                    {isBusy ? t("admin.savingAction") : t("admin.saveAction")}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant={cat.isActive ? "ghost" : "primary"}
                    disabled={isBusy}
                    onClick={() => void toggleActive(cat)}
                  >
                    {cat.isActive ? t("admin.deactivateAction") : t("admin.enableAction")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
