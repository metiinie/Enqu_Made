"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { showActionToast } from "@/lib/action-toast";
import { ApiError, apiFetch } from "@/lib/api";
import { t } from "@/lib/i18n";
import { etb, formatMinorForInput, parseEtbToMinor } from "@/lib/money";

type RefundReasonOption = "DAMAGED" | "NOT_AS_DESCRIBED" | "NOT_DELIVERED" | "OTHER";

const REASON_OPTIONS: readonly { code: RefundReasonOption; label: string }[] = [
  { code: "DAMAGED", label: "Arrived damaged" },
  { code: "NOT_AS_DESCRIBED", label: "Item not as described" },
  { code: "NOT_DELIVERED", label: "Marked delivered, not received" },
  { code: "OTHER", label: "Other issue" },
];

interface RequestRefundFormProps {
  orderId: string;
  orderItemId: string;
  maxRefundableMinor: number;
}

export function RequestRefundForm({
  orderId,
  orderItemId,
  maxRefundableMinor,
}: RequestRefundFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amountEtb, setAmountEtb] = useState(() => formatMinorForInput(maxRefundableMinor));
  const [reasonCode, setReasonCode] = useState<RefundReasonOption>("DAMAGED");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (maxRefundableMinor <= 0) {
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (reasonCode === "OTHER" && note.trim().length < 5) {
      setError("Please describe the issue (at least 5 characters).");
      return;
    }

    let parsedMinor: number;
    try {
      parsedMinor = parseEtbToMinor(amountEtb);
      if (parsedMinor <= 0 || parsedMinor > maxRefundableMinor) {
        setError(
          t("orders.refundAmountInvalid", {
            maxEtb: formatMinorForInput(maxRefundableMinor),
          })
        );
        return;
      }
    } catch {
      setError(
        t("orders.refundAmountInvalid", {
          maxEtb: formatMinorForInput(maxRefundableMinor),
        })
      );
      return;
    }

    setPending(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/account/orders/${orderId}/items/${orderItemId}/refund-request`, {
        method: "POST",
        body: JSON.stringify({
          amountMinor: parsedMinor,
          reasonCode,
          note: note.trim() || null,
        }),
      });
      setSubmitted(true);
      setOpen(false);
      showActionToast({
        dedupeKey: `refund-${orderItemId}`,
        title: "Refund request submitted",
        message: "Our team has received your request for review.",
      });
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not submit refund request.");
    } finally {
      setPending(false);
    }
  }

  if (submitted) {
    return (
      <p className="mt-2 text-xs font-medium text-[var(--green-strong)]">
        Refund request submitted for admin review.
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 min-h-11 text-xs font-semibold text-[var(--clay-strong)] underline"
      >
        Request refund / report issue
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mt-3 rounded-xl border border-[var(--sand-dark)] bg-[var(--offwhite)] p-3 space-y-2.5"
    >
      <div>
        <label
          htmlFor={`refund-amount-${orderItemId}`}
          className="block text-xs font-semibold text-[var(--charcoal)]"
        >
          {t("orders.refundAmountLabel", { maxEtb: formatMinorForInput(maxRefundableMinor) })}
        </label>
        <input
          id={`refund-amount-${orderItemId}`}
          type="text"
          inputMode="decimal"
          value={amountEtb}
          onChange={(e) => setAmountEtb(e.target.value)}
          className="mt-1 h-10 w-full rounded-md border border-[var(--sand-dark)] bg-white px-2.5 text-xs text-[var(--charcoal)]"
        />
      </div>

      <div>
        <label
          htmlFor={`refund-code-${orderItemId}`}
          className="block text-xs font-semibold text-[var(--charcoal)]"
        >
          {t("orders.refundReasonLabel")} ({etb(maxRefundableMinor)})
        </label>
        <select
          id={`refund-code-${orderItemId}`}
          value={reasonCode}
          onChange={(e) => setReasonCode(e.target.value as RefundReasonOption)}
          className="mt-1 h-10 w-full rounded-md border border-[var(--sand-dark)] bg-white px-2.5 text-xs text-[var(--charcoal)]"
        >
          {REASON_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor={`refund-reason-${orderItemId}`}
          className="block text-xs font-semibold text-[var(--charcoal)]"
        >
          {t("orders.refundDetailsLabel")}
        </label>
        <textarea
          id={`refund-reason-${orderItemId}`}
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Describe damage, missing item, or return details..."
          className="mt-1 w-full rounded-md border border-[var(--sand-dark)] bg-white p-2 text-xs"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" disabled={pending}>
          {pending ? "Submitting..." : "Submit refund request"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
