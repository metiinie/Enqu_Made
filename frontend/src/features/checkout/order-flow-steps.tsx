import Link from "next/link";
import { Check } from "lucide-react";

import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type OrderFlowStage = "cart" | "delivery" | "payment" | "confirmation";

const STAGES: readonly {
  id: OrderFlowStage;
  labelKey: "steps.cart" | "steps.delivery" | "steps.payment" | "steps.confirmation";
  href?: string;
}[] = [
  { id: "cart", labelKey: "steps.cart", href: "/cart" },
  { id: "delivery", labelKey: "steps.delivery" },
  { id: "payment", labelKey: "steps.payment" },
  { id: "confirmation", labelKey: "steps.confirmation" },
];

export function OrderFlowSteps({ current }: { current: OrderFlowStage }) {
  const currentIdx = STAGES.findIndex((s) => s.id === current);
  const progressPct = Math.round(((currentIdx + 1) / STAGES.length) * 100);

  return (
    <nav
      aria-label="Checkout steps"
      className="rounded-2xl border border-[var(--sand-dark)] bg-white px-4 py-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <span className="font-semibold text-[var(--charcoal)]">
          {t(STAGES[currentIdx]?.labelKey ?? "steps.delivery")}
        </span>
        <span className="font-medium tabular-nums">
          {t("checkout.progressPercentLabel", {
            step: currentIdx + 1,
            total: STAGES.length,
          })}
        </span>
      </div>

      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--sand)]"
      >
        <div
          className="h-full rounded-full bg-[var(--clay)]"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {STAGES.map((stage, idx) => {
          const isCompleted = idx < currentIdx;
          const isCurrent = idx === currentIdx;
          const stepBadge = (
            <span
              className={cn(
                "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                isCompleted
                  ? "bg-[var(--green)] text-white"
                  : isCurrent
                    ? "bg-[var(--clay-strong)] text-white"
                    : "bg-[var(--sand)] text-[var(--muted)]"
              )}
              aria-hidden="true"
            >
              {isCompleted ? <Check className="h-3.5 w-3.5" /> : idx + 1}
            </span>
          );

          const label = (
            <span
              className={cn(
                "truncate text-xs font-semibold sm:text-sm",
                isCurrent
                  ? "text-[var(--charcoal)]"
                  : isCompleted
                    ? "text-[var(--green-strong)]"
                    : "text-[var(--muted)]"
              )}
            >
              {t(stage.labelKey)}
            </span>
          );

          return (
            <li
              key={stage.id}
              aria-current={isCurrent ? "step" : undefined}
              className="flex min-w-0 items-center gap-2"
            >
              {isCompleted && stage.href ? (
                <Link
                  href={stage.href}
                  className="inline-flex min-w-0 items-center gap-2 hover:underline"
                >
                  {stepBadge}
                  {label}
                </Link>
              ) : (
                <div className="inline-flex min-w-0 items-center gap-2">
                  {stepBadge}
                  {label}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
