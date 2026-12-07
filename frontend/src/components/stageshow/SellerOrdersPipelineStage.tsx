"use client";

import { useCallback } from "react";
import { CheckCircle2, PackageCheck, ShoppingBag, Truck } from "lucide-react";

import { Badge, Card, Count, Meter, Row, Stage, Text, Window, type Act } from "./kit";
import "./enku-look.css";

interface OrdersPipelineSceneState {
  activeRatio: number;
  deliveredCount: number;
  inFlightCount: number;
}

export interface SellerOrdersPipelineStageProps {
  totalOrders: number;
  actionNeededCount: number;
  dispatchedCount: number;
  deliveredCount: number;
  totalNetMinor: number;
}

export function SellerOrdersPipelineStage({
  totalOrders,
  actionNeededCount,
  dispatchedCount,
  deliveredCount,
  totalNetMinor,
}: SellerOrdersPipelineStageProps) {
  const safeTotal = Math.max(1, totalOrders);
  const completionRatio = Math.min(1, Math.max(0.15, deliveredCount / safeTotal));
  const initialState: OrdersPipelineSceneState = {
    activeRatio: Math.max(0.1, completionRatio * 0.5),
    deliveredCount: Math.max(0, deliveredCount - 1),
    inFlightCount: actionNeededCount + dispatchedCount,
  };
  const posterState: OrdersPipelineSceneState = {
    activeRatio: completionRatio,
    deliveredCount,
    inFlightCount: actionNeededCount + dispatchedCount,
  };

  const script = useCallback(
    async (act: Act<OrdersPipelineSceneState>) => {
      await act.wait(300);
      await act.set({
        activeRatio: completionRatio,
        deliveredCount,
        inFlightCount: actionNeededCount + dispatchedCount,
      });
      await act.wait(2200);
    },
    [actionNeededCount, completionRatio, deliveredCount, dispatchedCount]
  );

  const formattedNet = `ETB ${Math.round(totalNetMinor / 100).toLocaleString("en-US")}`;

  return (
    <div
      className="w-full max-w-full overflow-hidden rounded-2xl border border-[var(--seller-border)] bg-[var(--seller-surface)]"
      role="region"
      aria-label="Live order fulfilment pipeline summary"
    >
      <Stage<OrdersPipelineSceneState>
        width={480}
        height={236}
        compact={{ below: 420, width: 320, height: 220 }}
        initial={initialState}
        poster={posterState}
        script={script}
        play="once"
        ground="orbs"
        className="enku-stage enku-seller-stage"
      >
        {(s, _rect, layout) => {
          const isCompact = layout === "compact";

          if (isCompact) {
            return (
              <div
                style={{
                  position: "absolute",
                  inset: 12,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                }}
              >
                <Window title="Fulfilment Pipeline" chrome="hairline">
                  <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 600, color: "var(--ss-text)" }}>
                        Active Queue
                      </span>
                      <Badge tone={actionNeededCount > 0 ? "warning" : "success"}>
                        {actionNeededCount} action
                      </Badge>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 20,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      {formattedNet}
                    </p>
                    <Meter value={s.activeRatio} tone="accent" style={{ width: "100%", height: 6 }} />
                  </div>
                </Window>
              </div>
            );
          }

          return (
            <Window
              title="Fulfilment Desk · Live Queue"
              chrome="native"
              toolbar={
                <Badge tone={actionNeededCount > 0 ? "warning" : "success"}>
                  {actionNeededCount > 0 ? `${actionNeededCount} need action` : "Queue clear"}
                </Badge>
              }
              style={{
                position: "absolute",
                left: 16,
                right: 16,
                top: 14,
                bottom: -14,
                boxShadow: "var(--ss-shadow-hero)",
              }}
            >
              <div
                style={{
                  padding: "12px 16px 24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  height: "100%",
                  background: "var(--ss-canvas)",
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Card pad="small" gap={4}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 11,
                        fontWeight: 600,
                        color: "var(--ss-text)",
                      }}
                    >
                      <ShoppingBag size={12} aria-hidden="true" />
                      Queue Net Value
                    </span>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 17,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      {formattedNet}
                    </p>
                  </Card>

                  <Card pad="small" gap={4}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: 11,
                        fontWeight: 600,
                        color: "var(--ss-text)",
                      }}
                    >
                      <CheckCircle2 size={12} aria-hidden="true" />
                      Delivered
                    </span>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 17,
                        fontWeight: 700,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--ss-text-strong)",
                      }}
                    >
                      <Count value={s.deliveredCount} /> / {totalOrders}
                    </p>
                  </Card>
                </div>

                <Card pad="small" flush>
                  <Row
                    pad={9}
                    lead={
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          background: "var(--ss-accent-soft)",
                          color: "var(--ss-text-strong)",
                        }}
                      >
                        <Truck size={13} aria-hidden="true" />
                      </span>
                    }
                    title={<Text style={{ fontSize: 12, fontWeight: 600 }}>Dispatch progress</Text>}
                    subtitle={
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
                        <Meter value={s.activeRatio} tone="accent" style={{ flex: 1, height: 6 }} />
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums",
                            color: "var(--ss-text-strong)",
                          }}
                        >
                          {Math.round(s.activeRatio * 100)}%
                        </span>
                      </div>
                    }
                    meta={
                      <Badge tone="accent" icon={<PackageCheck size={10} aria-hidden="true" />}>
                        {dispatchedCount} transit
                      </Badge>
                    }
                  />
                </Card>
              </div>
            </Window>
          );
        }}
      </Stage>
    </div>
  );
}
