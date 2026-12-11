"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";

interface OrderItemReviewFormProps {
  orderItemId: string;
  existingReviewId?: string | null;
  initialProductStars?: number | null;
  initialSellerStars?: number | null;
  initialBody?: string | null;
}

export function OrderItemReviewForm({
  orderItemId,
  existingReviewId,
  initialProductStars,
  initialSellerStars,
  initialBody,
}: OrderItemReviewFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [productStars, setProductStars] = useState<number>(initialProductStars ?? 5);
  const [sellerStars, setSellerStars] = useState<string>(
    initialSellerStars ? String(initialSellerStars) : ""
  );
  const [body, setBody] = useState<string>(initialBody ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const isEdit = Boolean(existingReviewId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setSavedMsg(null);
    try {
      const parsedSellerStars = sellerStars ? Number(sellerStars) : null;
      if (isEdit && existingReviewId) {
        await apiFetch(`/api/v1/reviews/${existingReviewId}`, {
          method: "PATCH",
          body: JSON.stringify({
            productStars,
            sellerStars: parsedSellerStars,
            body: body.trim() || null,
          }),
        });
        setSavedMsg("Your verified review has been updated.");
      } else {
        await apiFetch("/api/v1/reviews", {
          method: "POST",
          body: JSON.stringify({
            orderItemId,
            productStars,
            sellerStars: parsedSellerStars,
            body: body.trim() || null,
          }),
        });
        setSavedMsg("Thank you! Your verified review is now published.");
      }
      setOpen(false);
      showActionToast({
        dedupeKey: `review-${orderItemId}`,
        title: isEdit ? "Review updated" : "Review published",
        message: "Thank you for sharing verified buyer feedback.",
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save review.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-2">
      {savedMsg && <p className="text-xs font-medium text-[var(--green-strong)]">{savedMsg}</p>}

      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="min-h-9 text-xs font-semibold text-[var(--green-strong)] underline"
        >
          {isEdit
            ? `Edit your verified review (${initialProductStars}/5★)`
            : "Write a verified buyer review"}
        </button>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-2 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] p-4 space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`pstars-${orderItemId}`}
                className="block text-xs font-semibold text-[var(--charcoal)]"
              >
                Product rating (1–5 stars, required)
              </label>
              <select
                id={`pstars-${orderItemId}`}
                value={productStars}
                onChange={(e) => setProductStars(Number(e.target.value))}
                className="mt-1 h-10 w-full rounded-md border border-[var(--sand-dark)] bg-white px-3 text-xs"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} star{n > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`sstars-${orderItemId}`}
                className="block text-xs font-semibold text-[var(--charcoal)]"
              >
                Seller experience (optional)
              </label>
              <select
                id={`sstars-${orderItemId}`}
                value={sellerStars}
                onChange={(e) => setSellerStars(e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-[var(--sand-dark)] bg-white px-3 text-xs"
              >
                <option value="">Skip seller rating</option>
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={String(n)}>
                    {n} star{n > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor={`rbody-${orderItemId}`}
              className="block text-xs font-semibold text-[var(--charcoal)]"
            >
              Written review (optional, max 2000 chars)
            </label>
            <textarea
              id={`rbody-${orderItemId}`}
              rows={3}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Share craftsmanship details, fit, or packaging experience..."
              className="mt-1 w-full rounded-md border border-[var(--sand-dark)] bg-white p-2.5 text-xs"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--danger)]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={pending}>
              {pending ? "Saving..." : isEdit ? "Update review" : "Publish verified review"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
