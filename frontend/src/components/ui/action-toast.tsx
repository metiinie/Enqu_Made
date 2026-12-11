"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Info, X } from "lucide-react";

import {
  dismissActionToast,
  subscribeActionToasts,
  type ActionToastItem,
} from "@/lib/action-toast";
import { cn } from "@/lib/utils";

export function ActionToastViewport() {
  const [items, setItems] = useState<ActionToastItem[]>([]);

  useEffect(() => {
    return subscribeActionToasts(setItems);
  }, []);

  if (items.length === 0) {
    return null;
  }

  return (
    <div
      aria-label="Action confirmations"
      className="pointer-events-none fixed right-3 bottom-20 left-3 z-[70] flex flex-col gap-2 sm:right-6 sm:bottom-6 sm:left-auto sm:w-full sm:max-w-sm"
    >
      {items.map((item) => {
        const isWarning = item.tone === "warning";
        const isInfo = item.tone === "info";
        return (
          <div
            key={item.id}
            role="status"
            aria-live="polite"
            className={cn(
              "pointer-events-auto flex items-start gap-3 rounded-2xl border bg-white p-3.5 shadow-xl ring-1 ring-black/5 transition-all",
              isWarning
                ? "border-[var(--gold)] bg-[var(--offwhite)]"
                : isInfo
                  ? "border-[var(--sand-dark)]"
                  : "border-[var(--green-strong)]/40"
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                isWarning
                  ? "bg-[var(--gold)]/25 text-[var(--charcoal)]"
                  : isInfo
                    ? "bg-[var(--sand)] text-[var(--forest)]"
                    : "bg-[var(--green)]/15 text-[var(--green-strong)]"
              )}
            >
              {isInfo ? (
                <Info className="h-4 w-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--charcoal)]">{item.title}</p>
              {item.message && (
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">{item.message}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => dismissActionToast(item.id)}
              aria-label={`Dismiss ${item.title}`}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--sand)] hover:text-[var(--charcoal)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
