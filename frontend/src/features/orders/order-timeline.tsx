"use client";

import { Clock, PackageCheck } from "lucide-react";

import type { OrderEventDto, ShipmentEventDto } from "@/lib/auth-types";
import { formatEatDateTime } from "@/lib/dates";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface TimelineShipmentRef {
  id?: string;
  shopName?: string | null;
  trackingRef?: string | null;
  status?: string | null;
  events?: ShipmentEventDto[];
}

export interface OrderTimelineProps {
  events?: OrderEventDto[];
  shipments?: TimelineShipmentRef[];
  variant?: "default" | "seller";
  title?: string;
  className?: string;
}

function formatEventLabel(ev: OrderEventDto): string {
  if (ev.toStatus) {
    return ev.toStatus.replace(/_/g, " ");
  }
  return ev.type.replace(/_/g, " ");
}

export function OrderTimeline({
  events = [],
  shipments = [],
  variant = "default",
  title,
  className,
}: OrderTimelineProps) {
  const isSeller = variant === "seller";
  const trackingRefs = shipments
    .map((s) => s.trackingRef)
    .filter((ref): ref is string => Boolean(ref && ref.trim()));

  const fallbackEvents = shipments.flatMap((s) =>
    (s.events ?? []).map((ev) => ({
      ...ev,
      shopName: s.shopName ?? null,
    }))
  );

  return (
    <section
      aria-label={title ?? t("orders.timelineHeading")}
      className={cn(
        isSeller
          ? "rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)] p-5"
          : "rounded-2xl border border-[var(--sand-dark)] bg-white p-5",
        className
      )}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock
            className={cn(
              "h-4 w-4",
              isSeller ? "text-[var(--seller-info-text)]" : "text-[var(--clay-strong)]"
            )}
            aria-hidden="true"
          />
          <h2
            className={cn(
              "text-sm font-bold",
              isSeller ? "text-[var(--seller-ink)]" : "text-[var(--charcoal)]"
            )}
          >
            {title ?? t("orders.timelineHeading")}
          </h2>
        </div>
        {trackingRefs.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {trackingRefs.map((ref) => (
              <span
                key={ref}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium",
                  isSeller
                    ? "border border-[var(--seller-border)] bg-[var(--seller-bg)] text-[var(--seller-ink)]"
                    : "border border-[var(--sand-dark)] bg-[var(--offwhite)] text-[var(--charcoal)]"
                )}
              >
                <PackageCheck className="h-3 w-3" aria-hidden="true" />
                {t("order.timelineTrackingRef", { ref })}
              </span>
            ))}
          </div>
        )}
      </div>

      {events.length > 0 ? (
        <ol
          className={cn(
            "relative space-y-4 border-l-2 pl-5",
            isSeller ? "border-[var(--seller-border)]" : "border-[var(--sand-dark)]"
          )}
        >
          {events.map((ev, idx) => {
            const isLatest = idx === 0;
            return (
              <li key={ev.id} className="relative">
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -left-[27px] top-1.5 h-3 w-3 rounded-full ring-4",
                    isSeller
                      ? cn(
                          "ring-[var(--seller-surface)]",
                          isLatest ? "bg-[var(--seller-accent)] ring-[var(--seller-ink)]/20" : "bg-[var(--seller-muted-text)]"
                        )
                      : cn(
                          "ring-white",
                          isLatest ? "bg-[var(--clay)]" : "bg-[var(--sand-dark)]"
                        )
                  )}
                />
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "text-xs font-bold uppercase tracking-wide",
                        isSeller ? "text-[var(--seller-ink)]" : "text-[var(--charcoal)]"
                      )}
                    >
                      {formatEventLabel(ev)}
                    </span>
                    {ev.actorRole && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase",
                          isSeller
                            ? "bg-[var(--seller-bg)] text-[var(--seller-muted-text)]"
                            : "bg-[var(--sand)] text-[var(--muted)]"
                        )}
                      >
                        {t("order.timelineActorPrefix", { role: ev.actorRole })}
                      </span>
                    )}
                  </div>
                  <time
                    dateTime={ev.createdAt}
                    className={cn(
                      "text-[11px] tabular-nums",
                      isSeller ? "text-[var(--seller-muted-text)]" : "text-[var(--muted)]"
                    )}
                  >
                    {formatEatDateTime(new Date(ev.createdAt))} EAT
                  </time>
                </div>
                {ev.note && (
                  <p
                    className={cn(
                      "mt-1 text-xs leading-relaxed",
                      isSeller ? "text-[var(--seller-muted-text)]" : "text-[var(--muted)]"
                    )}
                  >
                    {ev.note}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      ) : fallbackEvents.length > 0 ? (
        <div className="space-y-3">
          <p
            className={cn(
              "text-xs font-medium",
              isSeller ? "text-[var(--seller-muted-text)]" : "text-[var(--muted)]"
            )}
          >
            {t("order.timelineFallbackSubtitle")}
          </p>
          <ol
            className={cn(
              "relative space-y-4 border-l-2 pl-5",
              isSeller ? "border-[var(--seller-border)]" : "border-[var(--sand-dark)]"
            )}
          >
            {fallbackEvents.map((ev, idx) => (
              <li key={ev.id} className="relative">
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -left-[27px] top-1.5 h-3 w-3 rounded-full ring-4",
                    isSeller
                      ? cn(
                          "ring-[var(--seller-surface)]",
                          idx === 0 ? "bg-[var(--seller-accent)]" : "bg-[var(--seller-muted-text)]"
                        )
                      : cn("ring-white", idx === 0 ? "bg-[var(--clay)]" : "bg-[var(--sand-dark)]")
                  )}
                />
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span
                    className={cn(
                      "text-xs font-bold uppercase tracking-wide",
                      isSeller ? "text-[var(--seller-ink)]" : "text-[var(--charcoal)]"
                    )}
                  >
                    {ev.status.replace(/_/g, " ")}
                  </span>
                  <time
                    dateTime={ev.createdAt}
                    className={cn(
                      "text-[11px] tabular-nums",
                      isSeller ? "text-[var(--seller-muted-text)]" : "text-[var(--muted)]"
                    )}
                  >
                    {formatEatDateTime(new Date(ev.createdAt))} EAT
                  </time>
                </div>
                {ev.note && (
                  <p
                    className={cn(
                      "mt-1 text-xs leading-relaxed",
                      isSeller ? "text-[var(--seller-muted-text)]" : "text-[var(--muted)]"
                    )}
                  >
                    {ev.note}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p
          className={cn(
            "text-xs",
            isSeller ? "text-[var(--seller-muted-text)]" : "text-[var(--muted)]"
          )}
        >
          {t("order.timelineEmpty")}
        </p>
      )}
    </section>
  );
}
