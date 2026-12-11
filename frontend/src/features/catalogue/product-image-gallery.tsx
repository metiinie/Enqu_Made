"use client";

import { useCallback, useEffect, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { SafeMediaImage } from "@/components/ui/safe-media-image";
import type { ProductImageDto } from "@/lib/auth-types";
import { t } from "@/lib/i18n";

interface ProductImageGalleryProps {
  images: ProductImageDto[];
  title: string;
  emptyLabel: string;
}

export function ProductImageGallery({
  images,
  title,
  emptyLabel,
}: ProductImageGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);

  const count = images.length;
  const safeIndex = count > 0 ? Math.min(selectedIndex, count - 1) : 0;
  const activeImage = images[safeIndex];

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setSelectedIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setSelectedIndex((prev) => (prev + 1) % count);
  }, [count]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setZoomOpen(false);
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "ArrowRight") goNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zoomOpen, goPrev, goNext]);

  function handleGalleryKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (count <= 1) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      goNext();
    } else if (e.key === "Home") {
      e.preventDefault();
      setSelectedIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setSelectedIndex(count - 1);
    }
  }

  return (
    <div
      className="space-y-3"
      onKeyDown={handleGalleryKeyDown}
      role="region"
      aria-label={title}
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-[var(--sand-dark)] bg-[var(--sand)]/50">
        <SafeMediaImage
          src={activeImage?.url}
          alt={activeImage?.alt ?? title}
          className="h-full w-full object-cover"
          fallback={
            <div className="flex h-full w-full items-center justify-center px-4 text-center text-sm text-[var(--muted)]">
              {emptyLabel}
            </div>
          }
        />

        {activeImage && (
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            aria-label={t("product.galleryZoomOpen")}
            className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-[var(--charcoal)] shadow-sm transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clay-strong)]"
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label={t("product.galleryPrevPhoto")}
              className="absolute left-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[var(--charcoal)] shadow-sm transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clay-strong)]"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label={t("product.galleryNextPhoto")}
              className="absolute right-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[var(--charcoal)] shadow-sm transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clay-strong)]"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <span
              aria-live="polite"
              className="absolute bottom-3 right-3 rounded-full bg-[var(--charcoal)]/85 px-2.5 py-1 text-xs font-semibold text-white tabular-nums"
            >
              {safeIndex + 1} / {count}
            </span>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-5" role="group" aria-label={title}>
          {images.map((img, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={img.id}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-pressed={active}
                aria-label={t("product.gallerySelectPhoto", {
                  index: idx + 1,
                  total: count,
                })}
                className={`aspect-square min-h-11 min-w-11 overflow-hidden rounded-xl border-2 bg-[var(--sand)]/40 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clay-strong)] ${
                  active
                    ? "border-[var(--clay-strong)] ring-2 ring-[var(--clay-strong)]/25"
                    : "border-[var(--charcoal)]/15 hover:border-[var(--clay-strong)]/60"
                }`}
              >
                <SafeMediaImage
                  src={img.url}
                  alt=""
                  className="h-full w-full object-cover"
                  fallback={<div className="h-full w-full bg-[var(--sand)]/60" />}
                />
              </button>
            );
          })}
        </div>
      )}

      {zoomOpen && activeImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeImage.alt ?? title}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--charcoal)]/90 p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-3xl flex-col items-center gap-3 rounded-2xl bg-[var(--offwhite)] p-4 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex w-full items-center justify-between gap-3">
              <p className="truncate text-sm font-semibold text-[var(--charcoal)]">
                {activeImage.alt ?? title}
                {count > 1 ? ` (${safeIndex + 1} / ${count})` : ""}
              </p>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label={t("product.galleryZoomClose")}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--sand-dark)] bg-white text-[var(--charcoal)] hover:bg-[var(--sand)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative flex w-full items-center justify-center overflow-hidden rounded-xl bg-[var(--sand)]/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeImage.url}
                alt={activeImage.alt ?? title}
                className="max-h-[68vh] w-auto max-w-full object-contain"
              />
              {count > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label={t("product.galleryPrevPhoto")}
                    className="absolute left-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[var(--charcoal)] shadow"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label={t("product.galleryNextPhoto")}
                    className="absolute right-3 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-[var(--charcoal)] shadow"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
