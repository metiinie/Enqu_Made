"use client";

import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock, Wallet } from "lucide-react";

import { Badge } from "@/components/stageshow/kit";
import "@/components/stageshow/enku-look.css";
import type { PayoutDto, PayoutStatus } from "@/lib/auth-types";
import { formatEatDate, formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { etb } from "@/lib/money";
import { cn } from "@/lib/utils";

type PayoutFilter = "ALL" | PayoutStatus;

function statusBadgeStyle(status: PayoutStatus): string {
  switch (status) {
    case "PAID":
      return "bg-[var(--seller-ink)] text-white";
    case "PENDING":
      return "bg-[var(--seller-accent)] text-[var(--seller-ink)]";
    case "CANCELLED":
    default:
      return "bg-[var(--danger)]/15 text-[var(--danger)]";
  }
}

export function SellerPayoutsHistory({ payouts }: { payouts: PayoutDto[] }) {
  const [filter, setFilter] = useState<PayoutFilter>("ALL");

  const counts = useMemo(() => {
    const paid = payouts.filter((p) => p.status === "PAID").length;
    const pending = payouts.filter((p) => p.status === "PENDING").length;
    const cancelled = payouts.filter((p) => p.status === "CANCELLED").length;
    return { all: payouts.length, paid, pending, cancelled };
  }, [payouts]);

  const visible = useMemo(() => {
    if (filter === "ALL") return payouts;
    return payouts.filter((p) => p.status === filter);
  }, [filter, payouts]);

  const filterTabs: Array<{ key: PayoutFilter; label: string; count: number }> = [
    { key: "ALL", label: "All", count: counts.all },
    { key: "PAID", label: "Paid", count: counts.paid },
    { key: "PENDING", label: "Pending", count: counts.pending },
    { key: "CANCELLED", label: "Cancelled", count: counts.cancelled },
  ];

  return (
    <section className="enku-seller-window enku-stage enku-seller-stage">
      <div className="enku-seller-window__chrome">
        <div className="flex items-center gap-2.5">
          <span className="enku-seller-window__dots" aria-hidden="true">
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
            <span className="enku-seller-window__dot" />
          </span>
          <Wallet className="h-4 w-4 text-[var(--seller-ink)]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[var(--seller-ink)]">Settlement Ledger</h2>
        </div>

        <Badge tone="neutral">{payouts.length} record(s)</Badge>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {payouts.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter payout settlements">
            {filterTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(tab.key)}
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition-colors",
                    active
                      ? "border-[var(--seller-accent)] bg-[var(--seller-accent)] text-[var(--seller-ink)]"
                      : "border-[var(--seller-border)] bg-[var(--seller-surface)] text-[var(--seller-ink)] hover:bg-[var(--seller-bg)]"
                  )}
                >
                  <span>{tab.label}</span>
                  <span className="rounded-full bg-[var(--seller-bg)] px-1.5 py-0.5 text-[10px] text-[var(--seller-ink)] tabular-nums">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {payouts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--seller-border)] bg-[var(--seller-bg)]/45 p-8 text-center">
            <Wallet
              className="mx-auto mb-2.5 h-7 w-7 text-[var(--seller-muted)]"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-[var(--seller-ink)]">
              {t("seller.payoutsEmpty")}
            </p>
            <p className="mt-1 text-xs text-[var(--seller-muted-text)]">
              Delivered sales accumulate into your Available Balance for manual ETB transfers.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <p className="rounded-2xl bg-[var(--seller-bg)]/60 p-6 text-center text-sm text-[var(--seller-muted-text)]">
            No payout records match this status.
          </p>
        ) : (
          <ul className="space-y-3">
            {visible.map((p) => (
              <li
                key={p.id}
                className="rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-bold text-[var(--seller-ink)] tabular-nums">
                      {etb(p.amountMinor)}
                    </span>
                    {p.reference && (
                      <span className="rounded-full bg-[var(--seller-info)]/20 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--seller-ink)]">
                        Ref: {p.reference}
                      </span>
                    )}
                  </div>

                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold",
                      statusBadgeStyle(p.status)
                    )}
                  >
                    {p.status === "PAID" && (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-[var(--seller-accent)]"
                        aria-hidden="true"
                      />
                    )}
                    {p.status}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--seller-muted-text)]">
                  <span>Method: {p.method ?? "Manual"}</span>
                  {(p.periodStart || p.periodEnd) && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                      {p.periodStart ? formatEatDate(new Date(p.periodStart)) : "—"} –{" "}
                      {p.periodEnd ? formatEatDate(new Date(p.periodEnd)) : "Present"}
                    </span>
                  )}
                </div>

                <p className="inline-flex items-center gap-1.5 text-xs text-[var(--seller-muted-text)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--seller-muted)]" aria-hidden="true" />
                  <span>
                    Created {formatEatDateTime(new Date(p.createdAt))} EAT
                    {p.paidAt ? ` · Paid ${formatEatDateTime(new Date(p.paidAt))} EAT` : ""}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
